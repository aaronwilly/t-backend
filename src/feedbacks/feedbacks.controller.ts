import {
  Controller,
  Get,
  Query,
  Param,
  HttpStatus,
  HttpCode,
  ParseIntPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiQuery,
  ApiParam,
} from '@nestjs/swagger';
import { FeedbacksService } from './feedbacks.service';
import {
  GetFeedbacksQueryDto,
  GetFeedbacksResponseDto,
  FeedbackDto,
} from './dto/feedback.dto';

@ApiTags('feedbacks')
@Controller('feedbacks')
export class FeedbacksController {
  constructor(private readonly feedbacksService: FeedbacksService) {}

  @Get()
  @ApiOperation({
    summary: 'Get all feedbacks with filters and pagination',
    description:
      'Retrieve a list of feedbacks, supporting filtering by reservation ID, ratings, search, and pagination.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Feedbacks retrieved successfully',
    type: GetFeedbacksResponseDto,
  })
  @ApiQuery({
    name: 'page',
    required: false,
    description: 'Page number',
    type: Number,
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Items per page',
    type: Number,
  })
  @ApiQuery({
    name: 'reservation_id',
    required: false,
    description: 'Filter by reservation ID',
    type: Number,
  })
  @ApiQuery({
    name: 'overall_stay',
    required: false,
    description: 'Filter by overall stay rating (1-5)',
    type: Number,
  })
  @ApiQuery({
    name: 'checkin',
    required: false,
    description: 'Filter by check-in rating (1-5)',
    type: Number,
  })
  @ApiQuery({
    name: 'mattress',
    required: false,
    description: 'Filter by mattress rating (1-5)',
    type: Number,
  })
  @ApiQuery({
    name: 'cleanliness',
    required: false,
    description: 'Filter by cleanliness rating (1-5)',
    type: Number,
  })
  @ApiQuery({
    name: 'search',
    required: false,
    description: 'Search in additional thoughts',
  })
  @ApiQuery({
    name: 'sortBy',
    required: false,
    description: 'Sort field',
    enum: ['id', 'reservation_id', 'overall_stay', 'submission_date'],
  })
  @ApiQuery({
    name: 'sortOrder',
    required: false,
    description: 'Sort order',
    enum: ['ASC', 'DESC'],
  })
  async findAll(
    @Query() query: GetFeedbacksQueryDto,
  ): Promise<GetFeedbacksResponseDto> {
    return this.feedbacksService.findAll(query);
  }

  @Get('stats')
  @ApiOperation({
    summary: 'Get feedback statistics',
    description:
      'Get aggregated statistics about feedbacks including counts and average ratings.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Feedback statistics retrieved successfully',
  })
  async getStats() {
    return this.feedbacksService.getFeedbackStats();
  }

  @Get(':reservationId')
  @ApiOperation({
    summary: 'Get feedback by reservation ID',
    description: 'Retrieve a specific feedback by its reservation ID.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Feedback retrieved successfully',
    type: FeedbackDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Feedback not found',
  })
  @ApiParam({
    name: 'reservationId',
    description: 'Reservation ID',
    example: 12345,
    type: Number,
  })
  @HttpCode(HttpStatus.OK)
  async findOne(
    @Param('reservationId', ParseIntPipe) reservationId: number,
  ): Promise<FeedbackDto> {
    return this.feedbacksService.findOne(reservationId);
  }
}
