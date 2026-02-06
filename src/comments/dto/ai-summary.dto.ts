import {
  IsString,
  IsOptional,
  IsNumber,
  IsArray,
  IsEnum,
  IsInt,
  Min,
  Max,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CommentType } from '../entities/comment.entity';

export class GenerateAiSummaryDto {
  @ApiPropertyOptional({ description: 'Filter by reservation ID' })
  @IsOptional()
  @IsString()
  reservation_id?: string;

  @ApiPropertyOptional({
    description: 'Number of days to look back for comments',
    default: 7,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  days?: number = 7;

  @ApiPropertyOptional({ description: 'Filter by user ID' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  user_id?: number;

  @ApiPropertyOptional({
    description: 'Comment types to include in summary',
    type: [String],
    enum: CommentType,
    isArray: true,
  })
  @IsOptional()
  @IsArray()
  @IsEnum(CommentType, { each: true })
  include_types?: CommentType[];

  @ApiPropertyOptional({
    description: 'Maximum number of comments to analyze',
    default: 100,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  max_comments?: number = 100;

  @ApiPropertyOptional({
    description: 'Force regenerate summary even if cached version exists',
  })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  force_refresh?: boolean = false;
}

export class AiSummaryResponseDto {
  @ApiProperty({ description: 'AI-generated summary content' })
  @IsString()
  summary: string;

  @ApiProperty({ description: 'Number of comments included in summary' })
  @IsNumber()
  comment_count: number;

  @ApiProperty({ description: 'Start date of analyzed comments' })
  date_range_start: Date;

  @ApiProperty({ description: 'End date of analyzed comments' })
  date_range_end: Date;

  @ApiPropertyOptional({ description: 'Comment types included in summary' })
  @IsOptional()
  @IsArray()
  include_types?: CommentType[];

  @ApiPropertyOptional({ description: 'Additional metadata about the summary' })
  @IsOptional()
  metadata?: Record<string, any>;

  @ApiProperty({ description: 'When the summary was generated' })
  generated_at: Date;

  @ApiProperty({ description: 'Whether this summary was retrieved from cache' })
  from_cache: boolean;

  @ApiPropertyOptional({ description: 'Cache expiration time' })
  @IsOptional()
  expires_at?: Date;
}

export class CachedSummariesDto {
  @ApiPropertyOptional({ description: 'Filter by reservation ID' })
  @IsOptional()
  @IsString()
  reservation_id?: string;

  @ApiPropertyOptional({ description: 'Filter by user ID' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  user_id?: number;

  @ApiPropertyOptional({
    description: 'Number of summaries to return',
    default: 10,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 10;

  @ApiPropertyOptional({
    description: 'Number of summaries to skip',
    default: 0,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number = 0;
}

export class CachedSummariesResponseDto {
  @ApiProperty({
    description: 'Array of cached AI summaries',
    type: [AiSummaryResponseDto],
  })
  @IsArray()
  summaries: AiSummaryResponseDto[];

  @ApiProperty({ description: 'Total number of cached summaries' })
  @IsNumber()
  total: number;

  @ApiProperty({ description: 'Number of summaries returned' })
  @IsNumber()
  count: number;
}
