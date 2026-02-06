import {
  BadRequestException,
  Controller,
  Get,
  Post,
  Put,
  UploadedFile,
  UseInterceptors,
  Body,
  Delete,
  Param,
  UseGuards,
  Query,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { v4 as uuidv4 } from 'uuid';
import { CreateBuildingUserDto } from './dto/create-building-user.dto';
import {
  UploadLogoDto,
  UpdateLogoDto,
  LogoResponseDto,
} from './dto/upload-logo.dto';
import {
  AssignBuildingsDto,
  UserBuildingsResponseDto,
} from './dto/manage-buildings.dto';
import { ZendeskBuildingPortalService } from './zendesk-building-portal.service';
import {
  ApiBearerAuth,
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiConsumes,
  ApiBody,
  ApiQuery,
} from '@nestjs/swagger';
import { JwtSimplifiedGuard } from 'src/reservation-history/auth/jwt-simplified.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard';

@ApiTags('Zendesk Units')
@ApiBearerAuth()
@UseGuards(JwtSimplifiedGuard)
@UseGuards(RolesGuard)
@Controller('zendesk-building-portal')
export class ZendeskBuildingPortalController {
  constructor(private readonly service: ZendeskBuildingPortalService) {}

  @Get('buildings')
  async getBuildings() {
    return this.service.getDistinctBuildings();
  }

  @Post('user')
  @UseInterceptors(
    FileInterceptor('logo', {
      storage: diskStorage({
        destination: './public/building-logos',
        filename: (_req, file, cb) => {
          const ext = extname(file.originalname);
          cb(null, `${uuidv4()}${ext}`);
        },
      }),
    }),
  )
  async createUser(
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: CreateBuildingUserDto,
  ) {
    return this.service.createBuildingUser(dto, file);
  }

  @Get('users')
  async getBuildingUsers() {
    return this.service.getAllBuildingUsers();
  }

  @Delete('user/:id')
  async deleteUser(@Param('id') id: string) {
    return this.service.deleteBuildingUser(id);
  }

  // ===============================
  // BUILDING LOGO S3 ENDPOINTS
  // ===============================

  @Post('logo/upload')
  @ApiOperation({ summary: 'Upload a building logo to S3' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        building: { type: 'string', description: 'Building name' },
        email: { type: 'string', description: 'User email' },
        file: {
          type: 'string',
          format: 'binary',
          description: 'Logo image file (jpeg, jpg, png, gif, webp - max 5MB)',
        },
      },
      required: ['building', 'email', 'file'],
    },
  })
  @ApiResponse({
    status: 201,
    description: 'Logo uploaded successfully',
    type: LogoResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'Bad request - invalid file or logo already exists for this building+email',
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: 5 * 1024 * 1024, // 5MB
      },
      fileFilter: (_req, file, cb) => {
        const allowedMimeTypes = [
          'image/jpeg',
          'image/jpg',
          'image/png',
          'image/gif',
          'image/webp',
        ];
        if (allowedMimeTypes.includes(file.mimetype)) {
          cb(null, true);
        } else {
          cb(
            new BadRequestException(
              'Invalid file type. Only images are allowed',
            ),
            false,
          );
        }
      },
    }),
  )
  async uploadLogo(
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: UploadLogoDto,
  ): Promise<LogoResponseDto> {
    if (!file) {
      throw new BadRequestException('No file provided');
    }
    return this.service.uploadBuildingLogo(dto.building, dto.email, file);
  }

  @Put('logo/update')
  @ApiOperation({ summary: 'Update an existing building logo in S3' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        building: { type: 'string', description: 'Building name' },
        email: { type: 'string', description: 'User email' },
        file: {
          type: 'string',
          format: 'binary',
          description: 'Logo image file (jpeg, jpg, png, gif, webp - max 5MB)',
        },
      },
      required: ['building', 'email', 'file'],
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Logo updated successfully',
    type: LogoResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Bad request - invalid file' })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: 5 * 1024 * 1024, // 5MB
      },
      fileFilter: (_req, file, cb) => {
        const allowedMimeTypes = [
          'image/jpeg',
          'image/jpg',
          'image/png',
          'image/gif',
          'image/webp',
        ];
        if (allowedMimeTypes.includes(file.mimetype)) {
          cb(null, true);
        } else {
          cb(
            new BadRequestException(
              'Invalid file type. Only images are allowed',
            ),
            false,
          );
        }
      },
    }),
  )
  async updateLogo(
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: UpdateLogoDto,
  ): Promise<LogoResponseDto> {
    if (!file) {
      throw new BadRequestException('No file provided');
    }
    return this.service.updateBuildingLogo(dto.building, dto.email, file);
  }

  @Get('logo')
  @ApiOperation({ summary: 'Get the logo URL for a building and email' })
  @ApiQuery({ name: 'building', required: true, description: 'Building name' })
  @ApiQuery({ name: 'email', required: true, description: 'User email' })
  @ApiResponse({
    status: 200,
    description: 'Logo URL retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        url: {
          type: 'string',
          nullable: true,
          description: 'Logo URL or null if not found',
        },
        building: { type: 'string', description: 'Building name' },
        email: { type: 'string', description: 'User email' },
      },
    },
  })
  async getLogo(
    @Query('building') building: string,
    @Query('email') email: string,
  ) {
    if (!building || !email) {
      throw new BadRequestException('Building name and email are required');
    }
    return this.service.getBuildingLogoUrl(building, email);
  }

  @Delete('logo')
  @ApiOperation({ summary: 'Delete a building logo from S3' })
  @ApiQuery({ name: 'building', required: true, description: 'Building name' })
  @ApiQuery({ name: 'email', required: true, description: 'User email' })
  @ApiResponse({ status: 200, description: 'Logo deleted successfully' })
  @ApiResponse({ status: 404, description: 'Logo not found' })
  async deleteLogo(
    @Query('building') building: string,
    @Query('email') email: string,
  ) {
    if (!building || !email) {
      throw new BadRequestException('Building name and email are required');
    }
    return this.service.deleteBuildingLogo(building, email);
  }

  // ===============================
  // MULTIPLE BUILDINGS MANAGEMENT
  // ===============================

  @Post('assign-buildings')
  @ApiOperation({ summary: 'Assign multiple buildings to a user' })
  @ApiResponse({
    status: 200,
    description: 'Buildings assigned successfully',
    type: UserBuildingsResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  async assignBuildings(
    @Body() dto: AssignBuildingsDto,
  ): Promise<UserBuildingsResponseDto> {
    return this.service.assignBuildingsToUser(dto.email, dto.buildings);
  }

  @Get('user-buildings')
  @ApiOperation({ summary: 'Get buildings assigned to a user' })
  @ApiQuery({ name: 'email', required: true, description: 'User email' })
  @ApiResponse({
    status: 200,
    description: 'User buildings retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        email: { type: 'string' },
        buildings: { type: 'array', items: { type: 'string' } },
      },
    },
  })
  @ApiResponse({ status: 404, description: 'User not found' })
  async getUserBuildings(@Query('email') email: string) {
    if (!email) {
      throw new BadRequestException('Email is required');
    }
    return this.service.getUserBuildings(email);
  }

  @Get('buildings-with-logos')
  @ApiOperation({ summary: 'Get all buildings with their logos for a user' })
  @ApiQuery({ name: 'email', required: true, description: 'User email' })
  @ApiResponse({
    status: 200,
    description: 'Buildings with logos retrieved successfully',
    schema: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          building: { type: 'string' },
          logoUrl: { type: 'string', nullable: true },
        },
      },
    },
  })
  @ApiResponse({ status: 404, description: 'User not found' })
  async getBuildingsWithLogos(@Query('email') email: string) {
    if (!email) {
      throw new BadRequestException('Email is required');
    }
    return this.service.getBuildingsWithLogos(email);
  }
}
