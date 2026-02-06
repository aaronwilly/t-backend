import { ApiProperty } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  IsNumber,
  IsDateString,
  Min,
  Max,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';

export class AutoMessageBackupDto {
  @ApiProperty({ description: 'Unique identifier for the auto message' })
  id: number;

  @ApiProperty({ description: 'Pivot point for timing', example: 'checkin' })
  pivot_point: string;

  @ApiProperty({
    description: 'Time from pivot point',
    example: '2 days before',
  })
  time_from_pivot: string;

  @ApiProperty({ description: 'Time unit', example: 'days' })
  time_unit: string;

  @ApiProperty({ description: 'Channels', example: 'Expedia Hyatus.co' })
  channels: string;

  @ApiProperty({
    description: 'Message subject',
    example: 'Welcome to your stay',
  })
  subject: string;

  @ApiProperty({ description: 'Template ID reference' })
  template_id: number;

  @ApiProperty({ description: 'Multiunit IDs (comma-separated)' })
  multiunit_id: string;

  @ApiProperty({ description: 'Message status', example: 'active' })
  status: string;

  @ApiProperty({ description: 'Message conditions (JSON)' })
  conditions: any;

  @ApiProperty({ description: 'Expiration date' })
  expiration: Date;

  @ApiProperty({ description: 'Building name' })
  building: string;

  @ApiProperty({ description: 'Template name' })
  template_name: string;

  @ApiProperty({ description: 'Required status' })
  required_status: string;

  @ApiProperty({
    description: 'Include past pivot time flag',
    example: false,
  })
  include_past_pivot_time: boolean;
}

export class GetAutoMessagesQueryDto {
  @ApiProperty({
    description: 'Page number for pagination',
    example: 1,
    required: false,
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  page?: number = 1;

  @ApiProperty({
    description: 'Number of items per page',
    example: 10,
    required: false,
    minimum: 1,
    maximum: 100,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number = 10;

  @ApiProperty({
    description: 'Filter by pivot point',
    example: 'checkin',
    required: false,
  })
  @IsOptional()
  @IsString()
  pivot_point?: string;

  @ApiProperty({
    description: 'Filter by template name',
    example: 'Welcome Template',
    required: false,
  })
  @IsOptional()
  @IsString()
  template_name?: string;

  @ApiProperty({
    description: 'Filter by channels',
    example: 'email',
    required: false,
  })
  @IsOptional()
  @IsString()
  channels?: string;

  @ApiProperty({
    description: 'Filter by multiunit ID',
    example: '12345',
    required: false,
  })
  @IsOptional()
  @IsString()
  multiunit_id?: string;

  @ApiProperty({
    description: 'Search term for subject or template name',
    example: 'welcome',
    required: false,
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiProperty({
    description: 'Sort field',
    example: 'id',
    required: false,
    enum: ['id', 'pivot_point', 'template_name', 'expiration'],
  })
  @IsOptional()
  @IsString()
  sort_by?: string = 'id';

  @ApiProperty({
    description: 'Sort order',
    example: 'ASC',
    required: false,
    enum: ['ASC', 'DESC'],
  })
  @IsOptional()
  @IsString()
  sort_order?: 'ASC' | 'DESC' = 'ASC';
}

export class GetAutoMessagesResponseDto {
  @ApiProperty({
    description: 'Array of auto messages',
    type: [AutoMessageBackupDto],
  })
  data: AutoMessageBackupDto[];

  @ApiProperty({ description: 'Pagination information' })
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
}
