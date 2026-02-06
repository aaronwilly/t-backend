import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  Param,
  HttpStatus,
  UseGuards,
  Req,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiQuery,
  ApiBody,
  ApiParam,
} from '@nestjs/swagger';
import { ScheduledMessagesService } from './scheduled-messages.service';
import {
  GetScheduledMessagesQueryDto,
  GetScheduledMessagesResponseDto,
  ExecutionStatsResponseDto,
  CreateScheduledMessageDto,
  CreateScheduledMessageResponseDto,
  CreateScheduledMessageBulkDto,
  CreateScheduledMessageBulkResponseDto,
  StopScheduledMessageDto,
  StopScheduledMessageResponseDto,
  GetGuestsQueryDto,
  GetGuestsResponseDto,
  MessageTemplatePreviewDto,
  FlowBulkRequestDto,
  FlowBulkResponseDto,
} from './dto/get-scheduled-messages.dto';
import { JwtSimplifiedGuard } from 'src/reservation-history/auth/jwt-simplified.guard';

@ApiTags('scheduled-messages')
@Controller('scheduled-messages')
export class ScheduledMessagesController {
  constructor(
    private readonly scheduledMessagesService: ScheduledMessagesService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Get scheduled messages executions',
    description:
      'Retrieve scheduled messages executions from AWS Step Functions with pagination and filtering support.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Scheduled messages retrieved successfully',
    type: GetScheduledMessagesResponseDto,
  })
  @ApiQuery({
    name: 'page',
    required: false,
    description: 'Page number',
    type: Number,
    example: 1,
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Items per page',
    type: Number,
    example: 10,
  })
  @ApiQuery({
    name: 'status',
    required: false,
    description:
      'Filter by status (SUCCEEDED, FAILED, RUNNING, etc.). If not provided, shows all scheduled messages',
    type: String,
  })
  @ApiQuery({
    name: 'name',
    required: false,
    description: 'Filter by execution name (partial match)',
    type: String,
  })
  @ApiQuery({
    name: 'sort_order',
    required: false,
    description: 'Sort order (ASC/DESC)',
    type: String,
    example: 'DESC',
  })
  async findAll(
    @Query() query: GetScheduledMessagesQueryDto,
  ): Promise<GetScheduledMessagesResponseDto> {
    return this.scheduledMessagesService.findAll(query);
  }

  @Get('stats')
  @ApiOperation({
    summary: 'Get scheduled messages statistics',
    description:
      'Retrieve aggregated statistics about scheduled message executions including counts by status, success rate, and time-based metrics.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Statistics retrieved successfully',
    type: ExecutionStatsResponseDto,
  })
  async getStats(): Promise<ExecutionStatsResponseDto> {
    return this.scheduledMessagesService.getStats();
  }

  @Post()
  @ApiOperation({
    summary: 'Create a new scheduled message',
    description:
      'Create a new scheduled message execution via AWS Step Functions.',
  })
  @ApiBody({ type: CreateScheduledMessageDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Scheduled message created successfully',
    type: CreateScheduledMessageResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid input data or send time must be in the future',
  })
  @ApiResponse({
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    description: 'Failed to create scheduled message via AWS API',
  })
  async create(
    @Body() createDto: CreateScheduledMessageDto,
  ): Promise<CreateScheduledMessageResponseDto> {
    return this.scheduledMessagesService.create(createDto);
  }

  @UseGuards(JwtSimplifiedGuard)
  @Post('bulk')
  @ApiOperation({
    summary: 'Create multiple scheduled messages',
    description:
      'Create multiple scheduled message executions via AWS Step Functions for bulk reservation IDs.',
  })
  @ApiBody({ type: CreateScheduledMessageBulkDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Bulk scheduled messages created successfully',
    type: CreateScheduledMessageBulkResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'Invalid input data, send time must be in the future, or reservation IDs array is empty',
  })
  @ApiResponse({
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    description: 'Failed to create bulk scheduled messages via AWS API',
  })
  async createBulk(
    @Req() req: any,
    @Body() createBulkDto: CreateScheduledMessageBulkDto,
  ): Promise<CreateScheduledMessageBulkResponseDto> {
    return this.scheduledMessagesService.createBulk(
      createBulkDto,
      req.user?.email,
    );
  }

  @Post('flow-bulk')
  @ApiOperation({
    summary:
      'Create message template, optional auto message, and schedule bulk messages in one request',
    description:
      'Orchestrates message template creation, optional automated (pivot-based) configuration, and schedules bulk messages so the client can trigger the full flow in a single API call.',
  })
  @ApiBody({ type: FlowBulkRequestDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Flow bulk pipeline executed successfully',
    type: FlowBulkResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'Invalid input data (e.g. missing required payload for delivery mode, invalid timestamps, or missing reservation IDs)',
  })
  @ApiResponse({
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    description:
      'Failed to execute flow bulk pipeline via AWS or database services',
  })
  async createFlowBulk(
    @Body() flowBulkDto: FlowBulkRequestDto,
  ): Promise<FlowBulkResponseDto> {
    return this.scheduledMessagesService.createFlowBulk(flowBulkDto);
  }

  @Post('stop')
  @ApiOperation({
    summary: 'Stop scheduled message execution(s)',
    description:
      'Stop running scheduled message execution(s) via AWS Step Functions. Supports multiple stopping methods.',
  })
  @ApiBody({ type: StopScheduledMessageDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Scheduled message execution(s) stopped successfully',
    type: StopScheduledMessageResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid parameters or missing identification method',
  })
  @ApiResponse({
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    description: 'Failed to stop scheduled message execution(s) via AWS API',
  })
  async stop(
    @Body() stopDto: StopScheduledMessageDto,
  ): Promise<StopScheduledMessageResponseDto> {
    return this.scheduledMessagesService.stop(stopDto);
  }

  @Get('message-templates/preview/:mtId')
  @ApiOperation({
    summary: 'Get message template preview',
    description:
      'Get detailed preview of a message template including subject, content, and metadata. Use this to show users what template they are selecting.',
  })
  @ApiParam({
    name: 'mtId',
    description: 'Message Template ID',
    type: Number,
    example: 37,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Message template preview retrieved successfully',
    type: MessageTemplatePreviewDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Message template not found',
  })
  async getMessageTemplatePreview(
    @Param('mtId') mtId: number,
  ): Promise<MessageTemplatePreviewDto> {
    return this.scheduledMessagesService.getMessageTemplatePreview(
      Number(mtId),
    );
  }

  @Get('message-templates')
  @ApiOperation({
    summary: 'Get all message templates for dropdown',
    description:
      'Get list of all available message templates with ID, name, and subject for filtering dropdown.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Message templates retrieved successfully',
    schema: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'number', example: 37 },
          template_name: { type: 'string', example: 'Welcome Message' },
          subject: { type: 'string', example: 'Welcome to your stay!' },
        },
      },
    },
  })
  async getAllMessageTemplatesForDropdown(): Promise<
    Array<{ id: number; template_name: string; subject: string }>
  > {
    return this.scheduledMessagesService.getAllMessageTemplatesForDropdown();
  }

  @Get('reservations')
  @ApiOperation({
    summary: 'Get reservations for quick selection',
    description:
      'Retrieve reservations filtered by building, date, or status for quick selection in scheduled messages. Only shows active reservations with checkout dates > today and checkin dates <= today. Date filter checks if the provided date falls between reservation dates.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Reservations retrieved successfully',
    type: GetGuestsResponseDto,
  })
  @ApiQuery({
    name: 'building',
    required: false,
    description:
      'Building name(s) to filter reservations (comma-separated for multiple)',
    type: String,
    example: 'The Noble,The Eddy',
  })
  @ApiQuery({
    name: 'date',
    required: false,
    description:
      'Date to filter reservations (YYYY-MM-DD). Shows reservations where this date falls between check-in and check-out dates. Use include_checkin/include_checkout to control endpoint inclusion.',
    type: String,
  })
  @ApiQuery({
    name: 'multiunit',
    required: false,
    description:
      'Multiunit ID(s) to filter reservations (comma-separated for multiple)',
    type: String,
    example: '4020814,4020815',
  })
  @ApiQuery({
    name: 'include_checkout',
    required: false,
    description:
      'Include reservations where the specified date equals the check-out date',
    type: Boolean,
    example: false,
  })
  @ApiQuery({
    name: 'include_checkin',
    required: false,
    description:
      'Include reservations where the specified date equals the check-in date',
    type: Boolean,
    example: false,
  })
  @ApiQuery({
    name: 'page',
    required: false,
    description: 'Page number',
    type: Number,
    example: 1,
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Items per page',
    type: Number,
    example: 50,
  })
  async getReservations(
    @Query() query: GetGuestsQueryDto,
  ): Promise<GetGuestsResponseDto> {
    return this.scheduledMessagesService.getReservations(query);
  }
}
