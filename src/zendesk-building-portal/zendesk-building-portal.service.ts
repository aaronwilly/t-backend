import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Model } from 'mongoose';
import { User, UserDocument } from 'src/users/schemas/user.schema';
import { CreateBuildingUserDto } from './dto/create-building-user.dto';
import { LogoResponseDto } from './dto/upload-logo.dto';
import * as bcrypt from 'bcrypt';
import * as fs from 'fs';
import * as path from 'path';
import { unlink } from 'fs/promises';
import {
  S3Client,
  DeleteObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { keys } from 'src/configs/keys';

@Injectable()
export class ZendeskBuildingPortalService {
  private readonly logger = new Logger(ZendeskBuildingPortalService.name);
  private readonly s3Client: S3Client;
  private readonly bucketName: string;

  constructor(
    @InjectModel(User.name, 'listings')
    private readonly userModel: Model<UserDocument>,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {
    // Initialize S3 client
    if (!keys.aws.accessKeyId || !keys.aws.secretAccessKey) {
      this.logger.warn(
        'AWS credentials not configured. S3 features will not work.',
      );
      this.s3Client = null;
      this.bucketName = keys.aws.s3BucketName;
    } else {
      this.s3Client = new S3Client({
        region: keys.aws.region,
        credentials: {
          accessKeyId: keys.aws.accessKeyId,
          secretAccessKey: keys.aws.secretAccessKey,
        },
      });
      this.bucketName = keys.aws.s3BucketName;
      this.logger.log(
        `S3 client initialized for bucket: ${this.bucketName} in region: ${keys.aws.region}`,
      );
    }
  }

  async getDistinctBuildings(): Promise<string[]> {
    const result = await this.dataSource.query(`
      SELECT DISTINCT building FROM apartment_attributes WHERE building IS NOT NULL ORDER BY building
    `);
    return result.map((row) => row.building);
  }

  async createBuildingUser(
    dto: CreateBuildingUserDto,
    file?: Express.Multer.File,
  ) {
    const existing = await this.userModel.findOne({
      $or: [{ email: dto.email }],
    });

    if (existing) {
      if (file?.filename) {
        const filePath = path.join(
          process.cwd(),
          'public/building-logos',
          file.filename,
        );
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      }
      throw new BadRequestException('Building/Email already in use');
    }

    const username = dto.building;
    const hashedPassword = await bcrypt.hash(dto.password, 10);

    const newUser = new this.userModel({
      username,
      email: dto.email,
      password: hashedPassword,
      role: 'client',
      logo: file?.filename,
    });

    await newUser.save();
    return { message: 'User created', id: newUser._id };
  }

  async getAllBuildingUsers(): Promise<Partial<User>[]> {
    const users = await this.userModel.find({ role: 'client' }).lean();
    return users.map(({ username, email, _id }) => ({
      id: _id,
      building: username,
      email,
    }));
  }

  async deleteBuildingUser(id: string) {
    const user = await this.userModel.findById(id);
    if (!user) throw new NotFoundException('User not found');

    if (user.logo) {
      const path = `./public/building-logos/${user.logo}`;
      try {
        await unlink(path);
      } catch (err) {
        console.warn('Logo file could not be deleted:', err.message);
      }
    }

    await this.userModel.findByIdAndDelete(id);
    return { message: 'User deleted' };
  }

  /**
   * Upload a building logo to S3
   */
  async uploadBuildingLogo(
    building: string,
    email: string,
    file: Express.Multer.File,
  ): Promise<LogoResponseDto> {
    if (!this.s3Client) {
      throw new BadRequestException(
        'S3 is not configured. Please add AWS credentials to environment variables.',
      );
    }

    try {
      // Validate file type
      const allowedMimeTypes = [
        'image/jpeg',
        'image/jpg',
        'image/png',
        'image/gif',
        'image/webp',
      ];
      if (!allowedMimeTypes.includes(file.mimetype)) {
        throw new BadRequestException(
          'Invalid file type. Only images are allowed (jpeg, jpg, png, gif, webp)',
        );
      }

      // Validate file size (max 5MB)
      const maxSize = 5 * 1024 * 1024; // 5MB
      if (file.size > maxSize) {
        throw new BadRequestException(
          'File size too large. Maximum size is 5MB',
        );
      }

      // Generate S3 key: building-logos/{building-name}_{email-hash}.{extension}
      const fileExtension = file.originalname.split('.').pop();
      const sanitizedBuilding = building
        .replace(/[^a-zA-Z0-9-_]/g, '-')
        .toLowerCase();
      const emailHash = Buffer.from(email)
        .toString('base64')
        .replace(/[^a-zA-Z0-9]/g, '')
        .substring(0, 16);
      const s3Key = `building-logos/${sanitizedBuilding}_${emailHash}.${fileExtension}`;

      // Check if logo already exists for this building + email combination
      const exists = await this.checkLogoExists(s3Key);
      if (exists) {
        throw new BadRequestException(
          `Logo already exists for building "${building}" and email "${email}". Use the update endpoint to replace it.`,
        );
      }

      // Upload to S3
      const upload = new Upload({
        client: this.s3Client,
        params: {
          Bucket: this.bucketName,
          Key: s3Key,
          Body: file.buffer,
          ContentType: file.mimetype,
          ACL: 'public-read', // Make the file publicly accessible
          Metadata: {
            building: building,
            email: email,
          },
        },
      });

      await upload.done();

      const logoUrl = `https://${this.bucketName}.s3.${keys.aws.region}.amazonaws.com/${s3Key}`;

      this.logger.log(
        `Logo uploaded successfully for building: ${building}, email: ${email}`,
      );

      return {
        url: logoUrl,
        building: building,
        email: email,
        message: 'Logo uploaded successfully',
      };
    } catch (error) {
      this.logger.error(
        `Failed to upload logo for building ${building}, email ${email}:`,
        error,
      );
      if (error instanceof BadRequestException) {
        throw error;
      }
      throw new BadRequestException(`Failed to upload logo: ${error.message}`);
    }
  }

  /**
   * Update an existing building logo in S3
   */
  async updateBuildingLogo(
    building: string,
    email: string,
    file: Express.Multer.File,
  ): Promise<LogoResponseDto> {
    if (!this.s3Client) {
      throw new BadRequestException(
        'S3 is not configured. Please add AWS credentials to environment variables.',
      );
    }

    try {
      // Validate file type
      const allowedMimeTypes = [
        'image/jpeg',
        'image/jpg',
        'image/png',
        'image/gif',
        'image/webp',
      ];
      if (!allowedMimeTypes.includes(file.mimetype)) {
        throw new BadRequestException(
          'Invalid file type. Only images are allowed (jpeg, jpg, png, gif, webp)',
        );
      }

      // Validate file size (max 5MB)
      const maxSize = 5 * 1024 * 1024; // 5MB
      if (file.size > maxSize) {
        throw new BadRequestException(
          'File size too large. Maximum size is 5MB',
        );
      }

      // Generate S3 key: building-logos/{building-name}_{email-hash}.{extension}
      const fileExtension = file.originalname.split('.').pop();
      const sanitizedBuilding = building
        .replace(/[^a-zA-Z0-9-_]/g, '-')
        .toLowerCase();
      const emailHash = Buffer.from(email)
        .toString('base64')
        .replace(/[^a-zA-Z0-9]/g, '')
        .substring(0, 16);
      const s3Key = `building-logos/${sanitizedBuilding}_${emailHash}.${fileExtension}`;

      // Upload to S3 (will overwrite if exists)
      const upload = new Upload({
        client: this.s3Client,
        params: {
          Bucket: this.bucketName,
          Key: s3Key,
          Body: file.buffer,
          ContentType: file.mimetype,
          ACL: 'public-read',
          Metadata: {
            building: building,
            email: email,
          },
        },
      });

      await upload.done();

      const logoUrl = `https://${this.bucketName}.s3.${keys.aws.region}.amazonaws.com/${s3Key}`;

      this.logger.log(
        `Logo updated successfully for building: ${building}, email: ${email}`,
      );

      return {
        url: logoUrl,
        building: building,
        email: email,
        message: 'Logo updated successfully',
      };
    } catch (error) {
      this.logger.error(
        `Failed to update logo for building ${building}, email ${email}:`,
        error,
      );
      if (error instanceof BadRequestException) {
        throw error;
      }
      throw new BadRequestException(`Failed to update logo: ${error.message}`);
    }
  }

  /**
   * Delete a building logo from S3
   */
  async deleteBuildingLogo(
    building: string,
    email: string,
  ): Promise<{ message: string }> {
    if (!this.s3Client) {
      throw new BadRequestException(
        'S3 is not configured. Please add AWS credentials to environment variables.',
      );
    }

    try {
      const sanitizedBuilding = building
        .replace(/[^a-zA-Z0-9-_]/g, '-')
        .toLowerCase();
      const emailHash = Buffer.from(email)
        .toString('base64')
        .replace(/[^a-zA-Z0-9]/g, '')
        .substring(0, 16);

      // Try to find the logo with any extension
      const extensions = ['jpg', 'jpeg', 'png', 'gif', 'webp'];
      let deleted = false;

      for (const ext of extensions) {
        const s3Key = `building-logos/${sanitizedBuilding}_${emailHash}.${ext}`;
        const exists = await this.checkLogoExists(s3Key);

        if (exists) {
          const deleteCommand = new DeleteObjectCommand({
            Bucket: this.bucketName,
            Key: s3Key,
          });

          await this.s3Client.send(deleteCommand);
          deleted = true;
          this.logger.log(
            `Logo deleted successfully for building: ${building}, email: ${email}`,
          );
          break;
        }
      }

      if (!deleted) {
        throw new NotFoundException(
          `No logo found for building "${building}" and email "${email}"`,
        );
      }

      return { message: 'Logo deleted successfully' };
    } catch (error) {
      this.logger.error(
        `Failed to delete logo for building ${building}, email ${email}:`,
        error,
      );
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new BadRequestException(`Failed to delete logo: ${error.message}`);
    }
  }

  /**
   * Get the logo URL for a building and email
   * Supports special building name "__ALL_BUILDINGS__" for group logos
   */
  async getBuildingLogoUrl(
    building: string,
    email: string,
  ): Promise<{ url: string | null; building: string; email: string }> {
    if (!this.s3Client) {
      this.logger.warn('S3 is not configured. Returning null for logo URL.');
      return { url: null, building, email };
    }

    try {
      const sanitizedBuilding = building
        .replace(/[^a-zA-Z0-9-_]/g, '-')
        .toLowerCase();
      const emailHash = Buffer.from(email)
        .toString('base64')
        .replace(/[^a-zA-Z0-9]/g, '')
        .substring(0, 16);

      // Try to find the logo with any extension
      const extensions = ['jpg', 'jpeg', 'png', 'gif', 'webp'];

      for (const ext of extensions) {
        const s3Key = `building-logos/${sanitizedBuilding}_${emailHash}.${ext}`;
        const exists = await this.checkLogoExists(s3Key);

        if (exists) {
          const logoUrl = `https://${this.bucketName}.s3.${keys.aws.region}.amazonaws.com/${s3Key}`;
          return { url: logoUrl, building, email };
        }
      }

      return { url: null, building, email };
    } catch (error) {
      this.logger.error(
        `Failed to get logo URL for building ${building}, email ${email}:`,
        error,
      );
      return { url: null, building, email };
    }
  }

  /**
   * Check if a logo exists in S3
   */
  private async checkLogoExists(s3Key: string): Promise<boolean> {
    try {
      const headCommand = new HeadObjectCommand({
        Bucket: this.bucketName,
        Key: s3Key,
      });

      await this.s3Client.send(headCommand);
      return true;
    } catch (error) {
      if (
        error.name === 'NotFound' ||
        error.$metadata?.httpStatusCode === 404
      ) {
        return false;
      }
      throw error;
    }
  }

  /**
   * Assign multiple buildings to a user
   */
  async assignBuildingsToUser(
    email: string,
    buildings: string[],
  ): Promise<{ email: string; buildings: string[]; message: string }> {
    try {
      // Find or create user
      let user = await this.userModel.findOne({ email });

      if (!user) {
        // Create new user with client role
        const tempPassword = '1@Password';
        const hashedPassword = await bcrypt.hash(tempPassword, 10);

        user = new this.userModel({
          email: email,
          username: buildings[0], // Use first building as username for compatibility
          password: hashedPassword,
          role: 'client',
          buildings: buildings,
        });

        await user.save();
        this.logger.log(
          `Created new user with email ${email} and assigned ${buildings.length} buildings`,
        );
      } else {
        // Update existing user's buildings
        user.buildings = buildings;
        await user.save();
        this.logger.log(
          `Updated user ${email} with ${buildings.length} buildings`,
        );
      }

      return {
        email: email,
        buildings: buildings,
        message: `Successfully assigned ${buildings.length} building(s) to user`,
      };
    } catch (error) {
      this.logger.error(`Failed to assign buildings to user ${email}:`, error);
      throw new BadRequestException(
        `Failed to assign buildings: ${error.message}`,
      );
    }
  }

  /**
   * Get buildings assigned to a user
   */
  async getUserBuildings(
    email: string,
  ): Promise<{ email: string; buildings: string[] }> {
    try {
      const user = await this.userModel.findOne({ email });

      if (!user) {
        throw new NotFoundException(`User with email ${email} not found`);
      }

      return {
        email: email,
        buildings: user.buildings || [],
      };
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      this.logger.error(`Failed to get buildings for user ${email}:`, error);
      throw new BadRequestException(
        `Failed to get user buildings: ${error.message}`,
      );
    }
  }

  /**
   * Get all buildings with their logos for a specific user
   */
  async getBuildingsWithLogos(
    email: string,
  ): Promise<Array<{ building: string; logoUrl: string | null }>> {
    try {
      const user = await this.userModel.findOne({ email });

      if (!user) {
        throw new NotFoundException(`User with email ${email} not found`);
      }

      const buildings = user.buildings || [];

      // Fetch logo URLs for all buildings
      const buildingsWithLogos = await Promise.all(
        buildings.map(async (building) => {
          const logoResult = await this.getBuildingLogoUrl(building, email);
          return {
            building: building,
            logoUrl: logoResult.url,
          };
        }),
      );

      return buildingsWithLogos;
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      this.logger.error(
        `Failed to get buildings with logos for user ${email}:`,
        error,
      );
      throw new BadRequestException(
        `Failed to get buildings with logos: ${error.message}`,
      );
    }
  }
}
