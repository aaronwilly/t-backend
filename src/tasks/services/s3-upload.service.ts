import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import {
  S3Client,
  DeleteObjectCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { keys } from '../../configs/keys';

export interface AttachmentMetadata {
  url: string;
  filename: string;
  size: number;
  contentType: string;
}

@Injectable()
export class S3UploadService {
  private readonly logger = new Logger(S3UploadService.name);
  private readonly s3Client: S3Client;
  private readonly bucketName: string;
  private readonly region: string;

  constructor() {
    // Initialize S3 client
    if (!keys.aws.accessKeyId || !keys.aws.secretAccessKey) {
      this.logger.warn(
        'AWS credentials not configured. S3 features will not work.',
      );
      this.s3Client = null;
      this.bucketName = keys.aws.s3BucketName;
      this.region = keys.aws.region;
    } else {
      this.s3Client = new S3Client({
        region: keys.aws.region,
        credentials: {
          accessKeyId: keys.aws.accessKeyId,
          secretAccessKey: keys.aws.secretAccessKey,
        },
      });
      this.bucketName = keys.aws.s3BucketName;
      this.region = keys.aws.region;
      this.logger.log(
        `S3 client initialized for bucket: ${this.bucketName} in region: ${this.region}`,
      );
    }
  }

  /**
   * Upload a file to S3
   */
  async uploadFile(
    file: Express.Multer.File,
    folder: string,
    resourceType: string,
    resourceId: string | number,
  ): Promise<AttachmentMetadata> {
    if (!this.s3Client) {
      throw new BadRequestException(
        'S3 is not configured. Please add AWS credentials to environment variables.',
      );
    }

    try {
      // Validate file type - allow images and common document types
      const allowedMimeTypes = [
        'image/jpeg',
        'image/jpg',
        'image/png',
        'image/gif',
        'image/webp',
        'application/pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'text/plain',
      ];

      if (!allowedMimeTypes.includes(file.mimetype)) {
        throw new BadRequestException(
          'Invalid file type. Allowed types: images (jpeg, png, gif, webp), PDF, Word, Excel, and text files',
        );
      }

      // Validate file size (max 10MB)
      const maxSize = 10 * 1024 * 1024; // 10MB
      if (file.size > maxSize) {
        throw new BadRequestException(
          'File size too large. Maximum size is 10MB',
        );
      }

      // Generate S3 key with timestamp to prevent overwrites
      const timestamp = Date.now();
      const fileExtension = file.originalname.split('.').pop();
      const sanitizedFilename = file.originalname
        .replace(/[^a-zA-Z0-9.-]/g, '_')
        .toLowerCase();
      const s3Key = `${folder}/${resourceType}-${resourceId}/${timestamp}-${sanitizedFilename}`;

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
            originalName: file.originalname,
            resourceType: resourceType,
            resourceId: resourceId.toString(),
            uploadedAt: new Date().toISOString(),
          },
        },
      });

      await upload.done();

      // Construct public URL
      const url = `https://${this.bucketName}.s3.${this.region}.amazonaws.com/${s3Key}`;

      this.logger.log(`File uploaded successfully to S3: ${url}`);

      return {
        url,
        filename: file.originalname,
        size: file.size,
        contentType: file.mimetype,
      };
    } catch (error) {
      this.logger.error(
        `Failed to upload file to S3: ${error.message}`,
        error.stack,
      );
      if (error instanceof BadRequestException) {
        throw error;
      }
      throw new BadRequestException(`Failed to upload file: ${error.message}`);
    }
  }

  /**
   * Upload multiple files to S3
   */
  async uploadMultipleFiles(
    files: Express.Multer.File[],
    folder: string,
    resourceType: string,
    resourceId: string | number,
  ): Promise<AttachmentMetadata[]> {
    if (!files || files.length === 0) {
      return [];
    }

    const uploadPromises = files.map((file) =>
      this.uploadFile(file, folder, resourceType, resourceId),
    );

    return await Promise.all(uploadPromises);
  }

  /**
   * Delete a file from S3 by its URL
   */
  async deleteFile(fileUrl: string): Promise<void> {
    if (!this.s3Client) {
      throw new BadRequestException('S3 is not configured.');
    }

    try {
      // Extract the S3 key from the URL
      const urlParts = fileUrl.split('.amazonaws.com/');
      if (urlParts.length < 2) {
        throw new BadRequestException('Invalid S3 URL format');
      }
      const s3Key = urlParts[1];

      const deleteCommand = new DeleteObjectCommand({
        Bucket: this.bucketName,
        Key: s3Key,
      });

      await this.s3Client.send(deleteCommand);
      this.logger.log(`File deleted successfully from S3: ${fileUrl}`);
    } catch (error) {
      this.logger.error(
        `Failed to delete file from S3: ${error.message}`,
        error.stack,
      );
      throw new BadRequestException(`Failed to delete file: ${error.message}`);
    }
  }

  /**
   * Delete multiple files from S3
   */
  async deleteMultipleFiles(fileUrls: string[]): Promise<void> {
    if (!fileUrls || fileUrls.length === 0) {
      return;
    }

    const deletePromises = fileUrls.map((url) => this.deleteFile(url));
    await Promise.all(deletePromises);
  }
}
