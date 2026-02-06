import { ApiProperty } from '@nestjs/swagger';
import {
  IsOptional,
  IsNumber,
  IsString,
  IsDateString,
  Min,
  Max,
} from 'class-validator';
import { Type } from 'class-transformer';

export class FeedbackDto {
  @ApiProperty({ description: 'Unique identifier for the feedback' })
  id: number;

  @ApiProperty({ description: 'Reservation ID this feedback belongs to' })
  reservation_id: number;

  @ApiProperty({ description: 'Key fob reminder status', example: 1 })
  key_fob_reminder: number;

  @ApiProperty({
    description: 'Whether there is additional feedback',
    example: 1,
  })
  has_additional_feedback: number;

  @ApiProperty({
    description: 'Overall stay rating (1-5)',
    example: 4,
    required: false,
  })
  overall_stay?: number;

  @ApiProperty({
    description: 'Check-in experience rating (1-5)',
    example: 5,
    required: false,
  })
  checkin?: number;

  @ApiProperty({
    description: 'Mattress quality rating (1-5)',
    example: 3,
    required: false,
  })
  mattress?: number;

  @ApiProperty({
    description: 'Cleanliness rating (1-5)',
    example: 4,
    required: false,
  })
  cleanliness?: number;

  @ApiProperty({
    description: 'Additional thoughts and comments',
    required: false,
  })
  additional_thoughts?: string;

  @ApiProperty({ description: 'Submission date and time', required: false })
  submission_date?: Date;

  @ApiProperty({
    description: 'Additional thoughts summary or sentiment',
    required: false,
  })
  additional_thoughts_sentiment?: string;
}

export class GetFeedbacksQueryDto {
  @ApiProperty({ description: 'Page number', required: false, example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  page?: number = 1;

  @ApiProperty({
    description: 'Number of items per page',
    required: false,
    example: 10,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number = 10;

  @ApiProperty({ description: 'Filter by reservation ID', required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  reservation_id?: number;

  @ApiProperty({
    description: 'Filter by overall stay rating',
    required: false,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(5)
  overall_stay?: number;

  @ApiProperty({ description: 'Filter by check-in rating', required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(5)
  checkin?: number;

  @ApiProperty({ description: 'Filter by mattress rating', required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(5)
  mattress?: number;

  @ApiProperty({ description: 'Filter by cleanliness rating', required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(5)
  cleanliness?: number;

  @ApiProperty({
    description: 'Search in additional thoughts',
    required: false,
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiProperty({
    description: 'Sort field',
    required: false,
    enum: ['id', 'reservation_id', 'overall_stay', 'submission_date'],
  })
  @IsOptional()
  @IsString()
  sortBy?: string = 'submission_date';

  @ApiProperty({
    description: 'Sort order',
    required: false,
    enum: ['ASC', 'DESC'],
  })
  @IsOptional()
  @IsString()
  sortOrder?: 'ASC' | 'DESC' = 'DESC';
}

export class PaginationDto {
  @ApiProperty({ description: 'Current page number', example: 1 })
  page: number;

  @ApiProperty({ description: 'Number of items per page', example: 10 })
  limit: number;

  @ApiProperty({ description: 'Total number of items', example: 260 })
  total: number;

  @ApiProperty({ description: 'Total number of pages', example: 26 })
  totalPages: number;

  @ApiProperty({ description: 'Whether there is a next page', example: true })
  hasNext: boolean;

  @ApiProperty({
    description: 'Whether there is a previous page',
    example: false,
  })
  hasPrev: boolean;
}

export class GetFeedbacksResponseDto {
  @ApiProperty({ description: 'Array of feedbacks', type: [FeedbackDto] })
  data: FeedbackDto[];

  @ApiProperty({ description: 'Pagination metadata', type: PaginationDto })
  pagination: PaginationDto;
}
