import { ApiProperty } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  IsNumber,
  IsBoolean,
  IsDateString,
  IsArray,
  Min,
  Max,
  ValidateIf,
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
  Validate,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';

@ValidatorConstraint({ name: 'ratingRangeValidation', async: false })
export class RatingRangeValidationConstraint
  implements ValidatorConstraintInterface
{
  validate(value: number, args: ValidationArguments) {
    const object = args.object as any;
    const minOverall = object.minOverall;
    const maxOverall = object.maxOverall;

    // If both are provided, minOverall must be <= maxOverall
    if (
      minOverall !== undefined &&
      minOverall !== null &&
      maxOverall !== undefined &&
      maxOverall !== null
    ) {
      return minOverall <= maxOverall;
    }

    // If only one is provided, it just needs to be >= 1
    return value >= 1;
  }

  defaultMessage(args: ValidationArguments) {
    const object = args.object as any;
    const minOverall = object.minOverall;
    const maxOverall = object.maxOverall;
    return `minOverall (${minOverall}) must be less than or equal to maxOverall (${maxOverall})`;
  }
}

export class ReviewDto {
  @ApiProperty({ description: 'Reservation ID' })
  reservation_id: string;

  @ApiProperty({ description: 'Review body content', required: false })
  body?: string;

  @ApiProperty({ description: 'Private feedback content', required: false })
  private_feedback?: string;

  @ApiProperty({ description: 'Review title', required: false })
  title?: string;

  @ApiProperty({ description: 'Overall rating', required: false })
  overall?: number;

  @ApiProperty({ description: 'Communication rating', required: false })
  communication?: number;

  @ApiProperty({ description: 'Room cleanliness rating', required: false })
  roomCleanliness?: number;

  @ApiProperty({ description: 'Value rating', required: false })
  value?: number;

  @ApiProperty({ description: 'Location rating', required: false })
  location?: number;

  @ApiProperty({ description: 'Facilities rating', required: false })
  facilities?: number;

  @ApiProperty({ description: 'Check-in rating', required: false })
  checkin?: number;

  @ApiProperty({ description: 'Accuracy rating', required: false })
  accuracy?: number;

  @ApiProperty({ description: 'Review tags', required: false })
  tags?: string;

  @ApiProperty({ description: 'Creation timestamp' })
  createdDateTime: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  LastUpdatedDateTime: Date;

  @ApiProperty({ description: 'Whether review is published' })
  is_published: number;

  @ApiProperty({ description: 'Whether review has been responded to' })
  responded: number;

  @ApiProperty({ description: 'Thread ID', required: false })
  thread_id?: number;

  @ApiProperty({ description: 'Whether review is expired' })
  is_expired: number;

  @ApiProperty({ description: 'Host to guest review flag' })
  host_to_guest_review: number;

  @ApiProperty({ description: 'Host to guest review date', required: false })
  host_to_guest_review_date?: Date;
}

export class GetReviewsQueryDto {
  @ApiProperty({
    description: 'Search text in body, title, or tags',
    required: false,
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiProperty({ description: 'Building name filter', required: false })
  @IsOptional()
  @IsString()
  building?: string;

  @ApiProperty({ description: 'City name filter', required: false })
  @IsOptional()
  @IsString()
  city?: string;

  @ApiProperty({ description: 'Channel name filter', required: false })
  @IsOptional()
  @IsString()
  channelName?: string;

  @ApiProperty({
    description: 'Filter by multi-unit IDs (comma-separated or array)',
    required: false,
    type: [String],
    example: ['building-123', 'building-456'],
  })
  @IsOptional()
  @IsString()
  multiunits?: string;

  @ApiProperty({ description: 'Filter by published status', required: false })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  published?: boolean;

  @ApiProperty({
    description: 'Start date for filtering reviews (YYYY-MM-DD)',
    required: false,
    example: '2025-09-04',
  })
  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @ApiProperty({
    description: 'End date for filtering reviews (YYYY-MM-DD)',
    required: false,
    example: '2025-09-08',
  })
  @IsOptional()
  @IsDateString()
  dateTo?: string;

  @ApiProperty({ description: 'Minimum overall rating', required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Validate(RatingRangeValidationConstraint)
  minOverall?: number;

  @ApiProperty({ description: 'Maximum overall rating', required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Validate(RatingRangeValidationConstraint)
  maxOverall?: number;

  @ApiProperty({
    description: 'Page number for pagination',
    required: false,
    default: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  page?: number = 1;

  @ApiProperty({
    description: 'Number of items per page',
    required: false,
    default: 10,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(10000)
  limit?: number = 10;

  @ApiProperty({
    description: 'Sort field',
    required: false,
    default: 'createdDateTime',
  })
  @IsOptional()
  @IsString()
  sortBy?: string = 'createdDateTime';

  @ApiProperty({ description: 'Sort order', required: false, default: 'DESC' })
  @IsOptional()
  @IsString()
  sortOrder?: 'ASC' | 'DESC' = 'DESC';

  @ApiProperty({
    description: 'Last created date time for keyset pagination',
    required: false,
  })
  @IsOptional()
  @IsDateString()
  lastCreatedDateTime?: string;

  @ApiProperty({
    description: 'Last reservation ID for keyset pagination',
    required: false,
  })
  @IsOptional()
  @IsString()
  lastId?: string;

  @ApiProperty({
    description:
      'Filter for negative reviews by criteria: ratings (ratings < 5.0), gpt (has negative core), sentiment (sentiment < 3), feedback (overall_stay <= 4), all (any criteria)',
    required: false,
    enum: ['ratings', 'gpt', 'sentiment', 'feedback', 'all'],
  })
  @IsOptional()
  @IsString()
  filter?: string;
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

  @ApiProperty({
    description: 'Cursor for next page (keyset pagination)',
    required: false,
  })
  nextPageCursor?: {
    lastCreatedDateTime: string;
    lastId: string;
  };
}

export class GetReviewsResponseDto {
  @ApiProperty({ description: 'Array of reviews' })
  data: ReviewDto[];

  @ApiProperty({ description: 'Pagination metadata', type: PaginationDto })
  pagination: PaginationDto;
}

export class ReviewWithReservationDto extends ReviewDto {
  @ApiProperty({ description: 'Reservation details' })
  reservation?: {
    reservation_id: string;
    user_id: string;
    property_id: string;
    multiunit_id: string;
    channel_name: string;
    building_name: string;
    city: string;
    date_from: Date;
    date_to: Date;
    guest_name: string;
    guest_email: string;
  };
}

// Monthly Ratings DTOs
export class MonthlyRatingDto {
  @ApiProperty({ description: 'Month in YYYY-MM format', example: '2024-11' })
  month: string;

  @ApiProperty({ description: 'Average rating for the month', example: 4.8 })
  average_rating: number;

  @ApiProperty({ description: 'Number of reviews in the month', example: 5 })
  review_count: number;
}

export class MultiunitMonthlyRatingsDto {
  @ApiProperty({ description: 'Multiunit ID', example: '3867371' })
  multiunit_id: string;

  @ApiProperty({ description: 'Building name', example: 'The Mason' })
  building_name: string;

  @ApiProperty({ description: 'City name', example: 'Denver', required: false })
  city?: string;

  @ApiProperty({ description: 'Monthly rating data', type: [MonthlyRatingDto] })
  monthly_data: MonthlyRatingDto[];
}

export class MonthlyRatingsResponseDto {
  @ApiProperty({
    description: 'List of multiunits with monthly ratings',
    type: [MultiunitMonthlyRatingsDto],
  })
  multiunits: MultiunitMonthlyRatingsDto[];

  @ApiProperty({ description: 'Total number of multiunits', example: 5 })
  total_multiunits: number;
}

export class GetMonthlyRatingsQueryDto {
  @ApiProperty({
    required: false,
    description: 'Filter by specific multiunit IDs (comma-separated)',
    example: '3867371,3867372',
  })
  @IsOptional()
  @IsString()
  multiunits?: string;

  @ApiProperty({
    required: false,
    description: 'Start month (YYYY-MM)',
    example: '2024-01',
  })
  @IsOptional()
  @IsString()
  monthFrom?: string;

  @ApiProperty({
    required: false,
    description: 'End month (YYYY-MM)',
    example: '2025-01',
  })
  @IsOptional()
  @IsString()
  monthTo?: string;

  @ApiProperty({
    required: false,
    description: 'City filter',
    example: 'Denver',
  })
  @IsOptional()
  @IsString()
  city?: string;

  @ApiProperty({
    required: false,
    description: 'Building name filter',
    example: 'The Mason',
  })
  @IsOptional()
  @IsString()
  building?: string;

  @ApiProperty({
    required: false,
    description: 'Minimum review count per month to include',
    example: 1,
    default: 1,
  })
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Type(() => Number)
  minReviews?: number;
}
