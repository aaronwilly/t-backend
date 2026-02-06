import {
  Controller,
  Get,
  Post,
  Query,
  Param,
  HttpStatus,
  HttpCode,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiQuery,
  ApiParam,
} from '@nestjs/swagger';
import { ReviewsService } from './reviews.service';
import {
  GetReviewsQueryDto,
  GetReviewsResponseDto,
  ReviewWithReservationDto,
  GetMonthlyRatingsQueryDto,
  MonthlyRatingsResponseDto,
} from './dto/review.dto';

@ApiTags('reviews')
@Controller('reviews')
export class ReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @Get()
  @ApiOperation({
    summary: 'Get all reviews with filtering and pagination',
    description:
      'Retrieve reviews with optional filtering by text search, building, city, channel name, published status, and overall rating range. Supports pagination.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Reviews retrieved successfully',
    type: GetReviewsResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid query parameters',
  })
  @ApiQuery({
    name: 'search',
    required: false,
    description: 'Search text in body, title, or tags',
  })
  @ApiQuery({
    name: 'building',
    required: false,
    description: 'Building name filter',
  })
  @ApiQuery({ name: 'city', required: false, description: 'City name filter' })
  @ApiQuery({
    name: 'channelName',
    required: false,
    description: 'Channel name filter',
  })
  @ApiQuery({
    name: 'multiunits',
    required: false,
    description: 'Filter by multi-unit IDs (comma-separated)',
    example: 'building-123,building-456',
  })
  @ApiQuery({
    name: 'published',
    required: false,
    description: 'Filter by published status',
  })
  @ApiQuery({
    name: 'dateFrom',
    required: false,
    description: 'Start date for filtering reviews (YYYY-MM-DD)',
    example: '2025-09-04',
  })
  @ApiQuery({
    name: 'dateTo',
    required: false,
    description: 'End date for filtering reviews (YYYY-MM-DD)',
    example: '2025-09-08',
  })
  @ApiQuery({
    name: 'minOverall',
    required: false,
    description: 'Minimum overall rating (1-5)',
  })
  @ApiQuery({
    name: 'maxOverall',
    required: false,
    description: 'Maximum overall rating (1-5)',
  })
  @ApiQuery({
    name: 'page',
    required: false,
    description: 'Page number for pagination',
    example: 1,
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Number of items per page',
    example: 10,
  })
  @ApiQuery({
    name: 'sortBy',
    required: false,
    description: 'Sort field',
    example: 'createdDateTime',
  })
  @ApiQuery({
    name: 'sortOrder',
    required: false,
    description: 'Sort order',
    enum: ['ASC', 'DESC'],
  })
  @ApiQuery({
    name: 'filter',
    required: false,
    description:
      'Filter negative reviews: ratings, gpt, sentiment, feedback, all',
    enum: ['ratings', 'gpt', 'sentiment', 'feedback', 'all'],
  })
  async findAll(
    @Query() query: GetReviewsQueryDto,
  ): Promise<GetReviewsResponseDto> {
    return this.reviewsService.findAll(query);
  }

  @Get('stats')
  @ApiOperation({
    summary: 'Get review statistics',
    description:
      'Get aggregated statistics about reviews including counts and average ratings.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Review statistics retrieved successfully',
  })
  async getStats() {
    return this.reviewsService.getReviewStats();
  }

  @Get('monthly-ratings')
  @ApiOperation({
    summary: 'Get monthly ratings by multiunit',
    description:
      'Get average ratings and review counts aggregated by month for each multiunit/building.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Monthly ratings retrieved successfully',
    type: MonthlyRatingsResponseDto,
  })
  @ApiQuery({
    name: 'multiunits',
    required: false,
    description: 'Filter by multiunit IDs (comma-separated)',
    example: '3867371,3867372',
  })
  @ApiQuery({
    name: 'monthFrom',
    required: false,
    description: 'Start month (YYYY-MM)',
    example: '2024-01',
  })
  @ApiQuery({
    name: 'monthTo',
    required: false,
    description: 'End month (YYYY-MM)',
    example: '2025-01',
  })
  @ApiQuery({
    name: 'city',
    required: false,
    description: 'Filter by city',
    example: 'Denver',
  })
  @ApiQuery({
    name: 'building',
    required: false,
    description: 'Filter by building name',
    example: 'The Mason',
  })
  @ApiQuery({
    name: 'minReviews',
    required: false,
    description: 'Minimum review count per month',
    example: 1,
  })
  async getMonthlyRatings(
    @Query() query: GetMonthlyRatingsQueryDto,
  ): Promise<MonthlyRatingsResponseDto> {
    return this.reviewsService.getMonthlyRatings(query);
  }

  @Get(':reservationId')
  @ApiOperation({
    summary: 'Get review by reservation ID',
    description:
      'Retrieve a specific review by its reservation ID, including related reservation information.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Review retrieved successfully',
    type: ReviewWithReservationDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Review not found',
  })
  @ApiParam({
    name: 'reservationId',
    description: 'Reservation ID',
    example: 'RES-123456',
  })
  @HttpCode(HttpStatus.OK)
  async findOne(
    @Param('reservationId') reservationId: string,
  ): Promise<ReviewWithReservationDto> {
    return this.reviewsService.findOne(reservationId);
  }

  @Post('update-ratings')
  @ApiOperation({
    summary: 'Update ratings field for all reviews',
    description:
      'Calculate and update the ratings field for all existing reviews based on channel name (Booking.com ratings are divided by 2)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Ratings updated successfully',
    schema: {
      type: 'object',
      properties: {
        message: {
          type: 'string',
          example: '1234 reviews updated successfully',
        },
        updatedCount: { type: 'number', example: 1234 },
      },
    },
  })
  @HttpCode(HttpStatus.OK)
  async updateRatings(): Promise<{ message: string; updatedCount: number }> {
    const updatedCount = await this.reviewsService.updateRatingsForAllReviews();
    return {
      message: `${updatedCount} reviews updated successfully`,
      updatedCount,
    };
  }
}
