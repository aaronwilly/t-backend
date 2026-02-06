import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Patch,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
  HttpStatus,
  HttpCode,
  ParseIntPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
// import { ThrottlerGuard, Throttle } from '@nestjs/throttler'; // TODO: Add throttler package

import { CommentsService, UserContext } from './comments.service';
import {
  CommentDto,
  CreateCommentDto,
  UpdateCommentDto,
  FindCommentsDto,
  CommentsResponseDto,
  PinCommentDto,
  CommentTagOptionsResponseDto,
} from './dto/comment.dto';
import {
  GenerateAiSummaryDto,
  AiSummaryResponseDto,
  CachedSummariesDto,
  CachedSummariesResponseDto,
} from './dto/ai-summary.dto';
import {
  SyncZendeskCommentsDto,
  ZendeskSyncResponseDto,
  ZendeskWebhookDto,
  GetZendeskCommentsDto,
  ZendeskTicketsResponseDto,
} from './dto/zendesk-sync.dto';

// Mock auth guard - replace with your actual auth guard
class AuthGuard {
  canActivate(): boolean {
    return true;
  }
}

@ApiTags('Comments')
@Controller('api/comments')
@UseGuards(AuthGuard)
@ApiBearerAuth()
export class CommentsController {
  constructor(private readonly commentsService: CommentsService) {}

  @Post()
  @ApiOperation({
    summary: 'Create a new comment',
    description:
      'Create a new comment with optional tags for categorization (e.g., ["payment", "check-in", "check-out"]).',
  })
  @ApiResponse({
    status: 201,
    description: 'Comment created successfully',
    type: CommentDto,
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 429, description: 'Too many requests' })
  async createComment(
    @Body() createCommentDto: CreateCommentDto,
    @Request() req: any,
  ): Promise<CommentDto> {
    const user: UserContext = this.extractUserFromRequest(req);
    return await this.commentsService.createComment(createCommentDto, user);
  }

  @Get()
  @ApiOperation({
    summary: 'Get comments with filtering and pagination',
    description:
      'Get comments with various filtering options including tags. Tags can be comma-separated for multiple tag filtering (e.g., tags=payment,check-in).',
  })
  @ApiResponse({
    status: 200,
    description: 'Comments retrieved successfully',
    type: CommentsResponseDto,
  })
  @ApiQuery({
    name: 'reservation_id',
    required: false,
    description: 'Filter by reservation ID',
  })
  @ApiQuery({
    name: 'user_id',
    required: false,
    description: 'Filter by user ID',
  })
  @ApiQuery({
    name: 'user_email',
    required: false,
    description: 'Filter by user email',
  })
  @ApiQuery({
    name: 'unattached',
    required: false,
    description: 'Show only unattached comments',
  })
  @ApiQuery({
    name: 'comment_type',
    required: false,
    description: 'Filter by comment type',
  })
  @ApiQuery({
    name: 'is_pinned',
    required: false,
    description: 'Show only pinned comments',
  })
  @ApiQuery({
    name: 'tags',
    required: false,
    description: 'Filter by tags (comma-separated, e.g., "payment,check-in")',
    example: 'payment,check-in',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Number of comments to return (max 100)',
  })
  @ApiQuery({
    name: 'offset',
    required: false,
    description: 'Number of comments to skip',
  })
  @ApiQuery({
    name: 'order_by',
    required: false,
    description: 'Field to order by',
  })
  @ApiQuery({
    name: 'order_direction',
    required: false,
    description: 'Order direction (ASC/DESC)',
  })
  @ApiQuery({
    name: 'from_date',
    required: false,
    description: 'Filter comments from this date',
  })
  @ApiQuery({
    name: 'to_date',
    required: false,
    description: 'Filter comments up to this date',
  })
  async findComments(
    @Query() findCommentsDto: FindCommentsDto,
    @Request() req: any,
  ): Promise<CommentsResponseDto> {
    const user: UserContext = this.extractUserFromRequest(req);
    return await this.commentsService.findComments(findCommentsDto, user);
  }

  @Get('tags/options')
  @ApiOperation({
    summary: 'Get all distinct comment tags for dropdown',
    description:
      'Returns all unique tags used in comments with their usage counts. Use this to populate tag selection dropdowns.',
  })
  @ApiResponse({
    status: 200,
    description: 'Comment tag options retrieved successfully',
    type: CommentTagOptionsResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getCommentTagOptions(): Promise<CommentTagOptionsResponseDto> {
    return await this.commentsService.getCommentTagOptions();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single comment by ID' })
  @ApiResponse({
    status: 200,
    description: 'Comment retrieved successfully',
    type: CommentDto,
  })
  @ApiResponse({ status: 404, description: 'Comment not found' })
  @ApiParam({ name: 'id', description: 'Comment ID' })
  async getCommentById(
    @Param('id', ParseIntPipe) id: number,
    @Request() req: any,
  ): Promise<CommentDto> {
    const user: UserContext = this.extractUserFromRequest(req);
    return await this.commentsService.getCommentById(id, user);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update a comment (only by author)' })
  @ApiResponse({
    status: 200,
    description: 'Comment updated successfully',
    type: CommentDto,
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({
    status: 403,
    description: 'Forbidden - can only update own comments',
  })
  @ApiResponse({ status: 404, description: 'Comment not found' })
  @ApiParam({ name: 'id', description: 'Comment ID' })
  async updateComment(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateCommentDto: UpdateCommentDto,
    @Request() req: any,
  ): Promise<CommentDto> {
    const user: UserContext = this.extractUserFromRequest(req);
    return await this.commentsService.updateComment(id, updateCommentDto, user);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft delete a comment (only by author or admin)' })
  @ApiResponse({ status: 204, description: 'Comment deleted successfully' })
  @ApiResponse({
    status: 403,
    description: 'Forbidden - can only delete own comments',
  })
  @ApiResponse({ status: 404, description: 'Comment not found' })
  @ApiParam({ name: 'id', description: 'Comment ID' })
  async deleteComment(
    @Param('id', ParseIntPipe) id: number,
    @Request() req: any,
  ): Promise<void> {
    const user: UserContext = this.extractUserFromRequest(req);
    await this.commentsService.deleteComment(id, user);
  }

  @Patch(':id/pin')
  @ApiOperation({ summary: 'Toggle pin status of a comment (admin only)' })
  @ApiResponse({
    status: 200,
    description: 'Comment pin status updated successfully',
    type: CommentDto,
  })
  @ApiResponse({ status: 403, description: 'Forbidden - admin only' })
  @ApiResponse({ status: 404, description: 'Comment not found' })
  @ApiParam({ name: 'id', description: 'Comment ID' })
  async pinComment(
    @Param('id', ParseIntPipe) id: number,
    @Body() pinCommentDto: PinCommentDto,
    @Request() req: any,
  ): Promise<CommentDto> {
    const user: UserContext = this.extractUserFromRequest(req);
    return await this.commentsService.pinComment(id, pinCommentDto, user);
  }

  // AI Integration Endpoints

  @Post('ai-summary/generate')
  // @UseGuards(ThrottlerGuard)
  // @Throttle(5, 3600) // 5 requests per hour // TODO: Add rate limiting
  @ApiOperation({ summary: 'Generate AI summary of comments' })
  @ApiResponse({
    status: 200,
    description: 'AI summary generated successfully',
    type: AiSummaryResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Bad request - no comments found' })
  @ApiResponse({ status: 429, description: 'Rate limit exceeded' })
  async generateAiSummary(
    @Body() generateDto: GenerateAiSummaryDto,
    @Request() req: any,
  ): Promise<AiSummaryResponseDto> {
    const user: UserContext = this.extractUserFromRequest(req);
    return await this.commentsService.generateAiSummary(generateDto, user);
  }

  @Get('ai-summary')
  @ApiOperation({ summary: 'Get cached AI summaries' })
  @ApiResponse({
    status: 200,
    description: 'Cached summaries retrieved successfully',
    type: CachedSummariesResponseDto,
  })
  @ApiQuery({
    name: 'reservation_id',
    required: false,
    description: 'Filter by reservation ID',
  })
  @ApiQuery({
    name: 'user_id',
    required: false,
    description: 'Filter by user ID',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Number of summaries to return',
  })
  @ApiQuery({
    name: 'offset',
    required: false,
    description: 'Number of summaries to skip',
  })
  async getCachedSummaries(
    @Query() dto: CachedSummariesDto,
  ): Promise<CachedSummariesResponseDto> {
    return await this.commentsService.getCachedSummaries(dto);
  }

  // Zendesk Integration Endpoints

  @Get('tickets/zendesk')
  @ApiOperation({
    summary: 'Get all distinct Zendesk tickets for confirmed reservations',
  })
  @ApiResponse({
    status: 200,
    description: 'Zendesk tickets retrieved successfully',
    type: ZendeskTicketsResponseDto,
  })
  @ApiQuery({
    name: 'status',
    required: false,
    description: 'Filter by reservation status',
  })
  @ApiQuery({
    name: 'search',
    required: false,
    description: 'Search by ticket subject, guest name, or reservation ID',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Number of tickets to return (default: 100)',
  })
  @ApiQuery({
    name: 'offset',
    required: false,
    description: 'Number of tickets to skip',
  })
  async getZendeskTickets(
    @Request() req: any,
    @Query() query: any = {},
  ): Promise<ZendeskTicketsResponseDto> {
    const user: UserContext = this.extractUserFromRequest(req);

    // Safely parse query parameters
    const status = query.status;
    const search = query.search;
    const limit = query.limit ? Math.max(1, parseInt(query.limit) || 100) : 100;
    const offset = query.offset ? Math.max(0, parseInt(query.offset) || 0) : 0;

    return await this.commentsService.getZendeskTickets(
      {
        status,
        search,
        limit,
        offset,
      },
      user,
    );
  }

  @Post('sync-zendesk')
  @ApiOperation({
    summary: 'Sync internal notes from Zendesk tickets',
    description:
      'Supports three modes: single ticket, multiple tickets, or all tickets',
  })
  @ApiResponse({
    status: 200,
    description: 'Zendesk comments synced successfully',
    type: ZendeskSyncResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'Bad request - must specify ticket_id, ticket_ids, or sync_all',
  })
  async syncZendeskComments(
    @Body() syncDto: SyncZendeskCommentsDto,
    @Request() req: any,
  ): Promise<ZendeskSyncResponseDto> {
    const user: UserContext = this.extractUserFromRequest(req);

    // Validate that at least one sync option is provided
    if (
      !syncDto.ticket_id &&
      !syncDto.ticket_ids?.length &&
      !syncDto.sync_all
    ) {
      throw new Error('Must specify ticket_id, ticket_ids, or sync_all=true');
    }

    return await this.commentsService.syncZendeskComments(syncDto, user);
  }

  @Get('zendesk/:ticket_id')
  @ApiOperation({ summary: 'Get comments synced from Zendesk ticket' })
  @ApiResponse({
    status: 200,
    description: 'Zendesk comments retrieved successfully',
    type: CommentsResponseDto,
  })
  @ApiParam({ name: 'ticket_id', description: 'Zendesk ticket ID' })
  async getZendeskComments(
    @Param('ticket_id', ParseIntPipe) ticketId: number,
    @Query() query: any = {},
  ): Promise<CommentsResponseDto> {
    // Safely parse query parameters
    const limit = query.limit ? Math.max(1, parseInt(query.limit) || 50) : 50;
    const offset = query.offset ? Math.max(0, parseInt(query.offset) || 0) : 0;

    const dto: GetZendeskCommentsDto = {
      ticket_id: ticketId,
      limit,
      offset,
    };
    return await this.commentsService.getZendeskComments(dto);
  }

  // Webhook endpoint (should be unguarded for external access)
  @Post('/webhooks/zendesk/comment')
  @ApiOperation({
    summary: 'Webhook endpoint for Zendesk comment notifications',
  })
  @ApiResponse({ status: 200, description: 'Webhook processed successfully' })
  @ApiResponse({ status: 400, description: 'Invalid webhook data' })
  async handleZendeskWebhook(
    @Body() webhookDto: ZendeskWebhookDto,
  ): Promise<{ status: string }> {
    await this.commentsService.handleZendeskWebhook(webhookDto);
    return { status: 'processed' };
  }

  // Private helper method to extract user context from request
  private extractUserFromRequest(req: any): UserContext {
    // TODO: Replace with actual user extraction logic from your auth system
    // This is a placeholder implementation
    return {
      id: req.user?.id || 1,
      email: req.user?.email || 'test@example.com',
      name: req.user?.name || 'Test User',
      role: req.user?.role || 'user',
    };
  }
}
