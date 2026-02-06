import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, Repository, IsNull } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { keys } from '../configs/keys';

import { Comment, CommentType } from './entities/comment.entity';
import { CommentAiSummary } from './entities/comment-ai-summary.entity';
import {
  CommentDto,
  CreateCommentDto,
  UpdateCommentDto,
  FindCommentsDto,
  CommentsResponseDto,
  PinCommentDto,
  CommentTagOptionDto,
  CommentTagOptionsResponseDto,
} from './dto/comment.dto';
import { TaskComment, ParentType } from '../tasks/entities/task-comment.entity';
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
  GetZendeskTicketsDto,
  ZendeskTicketsResponseDto,
} from './dto/zendesk-sync.dto';

export interface UserContext {
  id: number;
  email: string;
  name?: string;
  role?: string;
}

@Injectable()
export class CommentsService {
  private readonly logger = new Logger(CommentsService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(Comment)
    private readonly commentRepository: Repository<Comment>,
    @InjectRepository(CommentAiSummary)
    private readonly aiSummaryRepository: Repository<CommentAiSummary>,
    private readonly httpService: HttpService,
  ) {}

  /**
   * Create a new comment using task_comments table
   */
  async createComment(
    createCommentDto: CreateCommentDto,
    user: UserContext,
  ): Promise<CommentDto> {
    // Validate content
    if (!createCommentDto.content?.trim()) {
      throw new BadRequestException('Comment content cannot be empty');
    }

    // Determine parent_type and link_id
    let parent_type = createCommentDto.parent_type || ParentType.GENERAL;
    let link_id = createCommentDto.link_id;

    // If reservation_id is provided, map it to the new structure
    if (createCommentDto.reservation_id) {
      parent_type = ParentType.RESERVATION;
      link_id = createCommentDto.reservation_id;
      await this.validateReservationAccess(
        createCommentDto.reservation_id,
        user,
      );
    }

    // Validate link_id based on parent_type
    if (!link_id) {
      throw new BadRequestException(
        `link_id is required for parent_type: ${parent_type}`,
      );
    }

    const now = new Date();

    // Process tags if provided
    const tags =
      createCommentDto.tags && createCommentDto.tags.length > 0
        ? JSON.stringify(createCommentDto.tags)
        : null;

    const query = `
      INSERT INTO task_comments (
        content, parent_type, link_id, user_id, user_email, 
        comment_type, tags, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const values = [
      createCommentDto.content.trim(),
      parent_type,
      link_id,
      user.id,
      user.email,
      createCommentDto.comment_type || CommentType.USER,
      tags,
      now,
      now,
    ];

    const result = await this.dataSource.query(query, values);
    const commentId = result.insertId;

    this.logger.log(`Comment created by user ${user.email}: ${commentId}`);

    return this.getCommentById(commentId);
  }

  /**
   * Find comments with filtering and pagination using task_comments table
   */
  async findComments(
    findCommentsDto: FindCommentsDto,
    user: UserContext,
  ): Promise<CommentsResponseDto> {
    const page = findCommentsDto.page || 1;
    const limit = Math.min(findCommentsDto.limit || 50, 100);
    const offset = (page - 1) * limit;

    // Build WHERE conditions
    const conditions = ['deleted_at IS NULL'];
    const params = [];

    if (findCommentsDto.parent_type) {
      conditions.push('parent_type = ?');
      params.push(findCommentsDto.parent_type);
    }

    if (findCommentsDto.link_id) {
      conditions.push('link_id = ?');
      params.push(findCommentsDto.link_id);
    }

    if (findCommentsDto.comment_type) {
      conditions.push('comment_type = ?');
      params.push(findCommentsDto.comment_type);
    }

    // Handle reservation_id for backward compatibility
    if (findCommentsDto.reservation_id) {
      await this.validateReservationAccess(
        findCommentsDto.reservation_id,
        user,
      );
      conditions.push('parent_type = ? AND link_id = ?');
      params.push(ParentType.RESERVATION, findCommentsDto.reservation_id);
    }

    if (findCommentsDto.user_id) {
      conditions.push('user_id = ?');
      params.push(findCommentsDto.user_id);
    }

    if (findCommentsDto.user_email) {
      conditions.push('user_email = ?');
      params.push(findCommentsDto.user_email);
    }

    if (findCommentsDto.is_pinned !== undefined) {
      conditions.push('is_pinned = ?');
      params.push(findCommentsDto.is_pinned);
    }

    if (findCommentsDto.from_date) {
      conditions.push('created_at >= ?');
      params.push(findCommentsDto.from_date);
    }

    if (findCommentsDto.to_date) {
      conditions.push('created_at <= ?');
      params.push(findCommentsDto.to_date);
    }

    // Handle tag filtering
    if (findCommentsDto.tags) {
      const tagList = findCommentsDto.tags
        .split(',')
        .map((tag) => tag.trim())
        .filter((tag) => tag);
      if (tagList.length > 0) {
        // Use JSON_OVERLAPS for MySQL 8.0.17+ or JSON_CONTAINS for older versions
        // This will match comments that have ANY of the specified tags
        const tagConditions = tagList
          .map(() => 'JSON_CONTAINS(tags, ?)')
          .join(' OR ');
        conditions.push(`(${tagConditions})`);
        tagList.forEach((tag) => params.push(JSON.stringify(tag)));
      }
    }

    if (findCommentsDto.search) {
      conditions.push('(content LIKE ? OR link_id LIKE ?)');
      const searchTerm = `%${findCommentsDto.search}%`;
      params.push(searchTerm, searchTerm);
    }

    if (findCommentsDto.user_email) {
      conditions.push('user_email = ?');
      params.push(findCommentsDto.user_email);
    }

    const whereClause = conditions.join(' AND ');

    const countQuery = `SELECT COUNT(*) as total FROM task_comments WHERE ${whereClause}`;
    const countResult = await this.dataSource.query(countQuery, params);
    const total = countResult[0].total;

    const orderBy = findCommentsDto.order_by || 'created_at';
    const orderDirection = findCommentsDto.order_direction || 'DESC';

    const query = `
      SELECT * FROM task_comments 
      WHERE ${whereClause}
      ORDER BY ${orderBy} ${orderDirection}
      LIMIT ${limit} OFFSET ${offset}
    `;

    const comments = await this.dataSource.query(query, params);

    return {
      comments: comments.map((comment) => this.mapTaskCommentToDto(comment)),
      total,
      count: comments.length,
      page,
      offset,
      limit,
    };
  }

  /**
   * Get a single comment by ID using task_comments table
   */
  async getCommentById(id: number, user?: UserContext): Promise<CommentDto> {
    const query =
      'SELECT * FROM task_comments WHERE id = ? AND deleted_at IS NULL';
    const result = await this.dataSource.query(query, [id]);

    if (!result || result.length === 0) {
      throw new NotFoundException('Comment not found');
    }

    const comment = result[0];

    // Validate access to reservation if comment is linked
    if (comment.parent_type === ParentType.RESERVATION && user) {
      await this.validateReservationAccess(comment.link_id, user);
    }

    return this.mapTaskCommentToDto(comment);
  }

  /**
   * Update a comment (only by author)
   */
  async updateComment(
    id: number,
    updateCommentDto: UpdateCommentDto,
    user: UserContext,
  ): Promise<CommentDto> {
    // Check if comment exists in task_comments table
    const query =
      'SELECT * FROM task_comments WHERE id = ? AND deleted_at IS NULL';
    const result = await this.dataSource.query(query, [id]);

    if (!result || result.length === 0) {
      throw new NotFoundException('Comment not found');
    }

    const comment = result[0];

    // Only author can update their own comment
    if (comment.user_id !== user.id && !this.isAdmin(user)) {
      throw new ForbiddenException('You can only update your own comments');
    }

    // Validate content if provided
    if (
      updateCommentDto.content !== undefined &&
      !updateCommentDto.content?.trim()
    ) {
      throw new BadRequestException('Comment content cannot be empty');
    }

    // Build update query dynamically based on provided fields
    const updateFields = [];
    const updateValues = [];

    if (updateCommentDto.content !== undefined) {
      updateFields.push('content = ?');
      updateValues.push(updateCommentDto.content.trim());
    }

    if (updateCommentDto.tags !== undefined) {
      updateFields.push('tags = ?');
      const tags =
        updateCommentDto.tags && updateCommentDto.tags.length > 0
          ? JSON.stringify(updateCommentDto.tags)
          : null;
      updateValues.push(tags);
    }

    // Always update updated_at
    updateFields.push('updated_at = ?');
    const now = new Date();
    updateValues.push(now);

    // Add id at the end for WHERE clause
    updateValues.push(id);

    // Update comment in task_comments table
    const updateQuery = `UPDATE task_comments SET ${updateFields.join(', ')} WHERE id = ?`;
    await this.dataSource.query(updateQuery, updateValues);

    this.logger.log(`Comment updated by user ${user.email}: ${id}`);

    // Return updated comment
    const updatedResult = await this.dataSource.query(query, [id]);
    return this.mapTaskCommentToDto(updatedResult[0]);
  }

  /**
   * Soft delete a comment (only by author or admin)
   */
  async deleteComment(id: number, user: UserContext): Promise<void> {
    // Check if comment exists in task_comments table
    const query =
      'SELECT * FROM task_comments WHERE id = ? AND deleted_at IS NULL';
    const result = await this.dataSource.query(query, [id]);

    if (!result || result.length === 0) {
      throw new NotFoundException('Comment not found');
    }

    const comment = result[0];

    // Only author or admin can delete
    if (comment.user_id !== user.id && !this.isAdmin(user)) {
      throw new ForbiddenException('You can only delete your own comments');
    }

    // Soft delete comment in task_comments table
    const deleteQuery = 'UPDATE task_comments SET deleted_at = ? WHERE id = ?';
    const now = new Date();
    await this.dataSource.query(deleteQuery, [now, id]);

    this.logger.log(`Comment deleted by user ${user.email}: ${id}`);
  }

  /**
   * Toggle pin status of a comment (admin only)
   */
  async pinComment(
    id: number,
    pinCommentDto: PinCommentDto,
    user: UserContext,
  ): Promise<CommentDto> {
    // if (!this.isAdmin(user)) {
    //   throw new ForbiddenException('Only admins can pin/unpin comments');
    // }

    // Check if comment exists in task_comments table
    const query =
      'SELECT * FROM task_comments WHERE id = ? AND deleted_at IS NULL';
    const result = await this.dataSource.query(query, [id]);

    if (!result || result.length === 0) {
      throw new NotFoundException('Comment not found');
    }

    // Update pin status in task_comments table
    const updateQuery =
      'UPDATE task_comments SET is_pinned = ?, updated_at = ? WHERE id = ?';
    const now = new Date();
    await this.dataSource.query(updateQuery, [
      pinCommentDto.is_pinned,
      now,
      id,
    ]);

    this.logger.log(
      `Comment ${pinCommentDto.is_pinned ? 'pinned' : 'unpinned'} by user ${user.email}: ${id}`,
    );

    // Return updated comment
    const updatedResult = await this.dataSource.query(query, [id]);
    return this.mapTaskCommentToDto(updatedResult[0]);
  }

  /**
   * Generate AI summary of comments
   */
  async generateAiSummary(
    generateDto: GenerateAiSummaryDto,
    user: UserContext,
  ): Promise<AiSummaryResponseDto> {
    // Check for cached summary first
    // if (!generateDto.force_refresh) {
    //   const cached = await this.getCachedSummary(generateDto);
    //   if (cached) {
    //     return {
    //       ...cached,
    //       from_cache: true,
    //     };
    //   }
    // }

    // Build query to get comments for summary
    const queryBuilder = this.commentRepository
      .createQueryBuilder('comment')
      .where('comment.deleted_at IS NULL');

    // Apply filters
    if (generateDto.reservation_id) {
      await this.validateReservationAccess(generateDto.reservation_id, user);
      queryBuilder.andWhere('comment.reservation_id = :reservation_id', {
        reservation_id: generateDto.reservation_id,
      });
    }

    if (generateDto.user_id) {
      queryBuilder.andWhere('comment.user_id = :user_id', {
        user_id: generateDto.user_id,
      });
    }

    if (generateDto.include_types && generateDto.include_types.length > 0) {
      queryBuilder.andWhere('comment.comment_type IN (:...types)', {
        types: generateDto.include_types,
      });
    }

    // Date range filter
    const days = generateDto.days || 7;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);
    // queryBuilder.andWhere('comment.created_at >= :start_date', {
    //   start_date: startDate,
    // });

    // Limit comments and order by date
    const maxComments = Math.min(generateDto.max_comments || 100, 500);
    queryBuilder.orderBy('comment.created_at', 'DESC').take(maxComments);

    const comments = await queryBuilder.getMany();

    if (comments.length === 0) {
      throw new BadRequestException(
        'No comments found for the specified criteria',
      );
    }

    // Generate AI summary
    const summaryContent = await this.callAiSummaryService(comments);
    console.log('summaryContent', summaryContent);
    // Cache the summary
    const endDate = new Date();
    const summary = await this.cacheSummary({
      reservation_id: generateDto.reservation_id,
      user_id: generateDto.user_id,
      summary_content: summaryContent,
      comment_count: comments.length,
      date_range_start: startDate,
      date_range_end: endDate,
      include_types: generateDto.include_types,
    });

    return {
      summary: summaryContent,
      comment_count: comments.length,
      date_range_start: startDate,
      date_range_end: endDate,
      include_types: generateDto.include_types,
      generated_at: summary.created_at,
      from_cache: false,
      expires_at: summary.expires_at,
    };
  }

  /**
   * Get cached AI summaries
   */
  async getCachedSummaries(
    dto: CachedSummariesDto,
  ): Promise<CachedSummariesResponseDto> {
    const queryBuilder = this.aiSummaryRepository
      .createQueryBuilder('summary')
      .where('summary.expires_at > :now', { now: new Date() });

    if (dto.reservation_id) {
      queryBuilder.andWhere('summary.reservation_id = :reservation_id', {
        reservation_id: dto.reservation_id,
      });
    }

    if (dto.user_id) {
      queryBuilder.andWhere('summary.user_id = :user_id', {
        user_id: dto.user_id,
      });
    }

    const total = await queryBuilder.getCount();

    const summaries = await queryBuilder
      .orderBy('summary.created_at', 'DESC')
      .skip(dto.offset || 0)
      .take(dto.limit || 10)
      .getMany();

    return {
      summaries: summaries.map((summary) => ({
        summary: summary.summary_content,
        comment_count: summary.comment_count,
        date_range_start: summary.date_range_start,
        date_range_end: summary.date_range_end,
        include_types: summary.include_types as CommentType[],
        metadata: summary.metadata,
        generated_at: summary.created_at,
        from_cache: true,
        expires_at: summary.expires_at,
      })),
      total,
      count: summaries.length,
    };
  }

  /**
   * Sync comments from Zendesk ticket
   */
  async syncZendeskComments(
    syncDto: SyncZendeskCommentsDto,
    user: UserContext,
  ): Promise<ZendeskSyncResponseDto> {
    this.logger.log(`Syncing Zendesk comments by user ${user.email}`);

    let totalSyncedCount = 0;
    let totalSkippedCount = 0;
    let totalFailedCount = 0;
    const allSyncedCommentIds: number[] = [];
    const globalErrors: string[] = [];
    const ticketResults: Array<{
      ticket_id: number;
      synced: number;
      skipped: number;
      failed: number;
      errors?: string[];
    }> = [];

    try {
      // Determine which tickets to sync
      let ticketIds: number[] = [];

      if (syncDto.sync_all) {
        // Get all available tickets
        this.logger.log('Syncing all available Zendesk tickets');
        ticketIds = await this.getAllAvailableTicketIds(user);
      } else if (syncDto.ticket_ids?.length) {
        // Use provided ticket IDs
        ticketIds = syncDto.ticket_ids;
        this.logger.log(
          `Syncing ${ticketIds.length} specified tickets: ${ticketIds.join(', ')}`,
        );
      } else if (syncDto.ticket_id) {
        // Single ticket
        ticketIds = [syncDto.ticket_id];
        this.logger.log(`Syncing single ticket: ${syncDto.ticket_id}`);
      } else {
        throw new Error('No tickets specified for sync');
      }

      // Process each ticket
      for (const ticketId of ticketIds) {
        const ticketResult = await this.syncSingleTicketComments(
          ticketId,
          syncDto,
          user,
        );

        ticketResults.push(ticketResult);
        totalSyncedCount += ticketResult.synced;
        totalSkippedCount += ticketResult.skipped;
        totalFailedCount += ticketResult.failed;
        allSyncedCommentIds.push(...(ticketResult.synced_comment_ids || []));

        if (ticketResult.errors?.length) {
          globalErrors.push(...ticketResult.errors);
        }
      }

      this.logger.log(
        `Zendesk sync completed: ${ticketResults.length} tickets processed, ${totalSyncedCount} synced, ${totalSkippedCount} skipped, ${totalFailedCount} failed`,
      );

      return {
        tickets_processed: ticketResults.length,
        synced_count: totalSyncedCount,
        skipped_count: totalSkippedCount,
        failed_count: totalFailedCount,
        synced_comment_ids: allSyncedCommentIds,
        ticket_results: ticketResults,
        errors: globalErrors,
      };
    } catch (error) {
      this.logger.error(`Failed to sync Zendesk comments:`, error);
      return {
        tickets_processed: 0,
        synced_count: totalSyncedCount,
        skipped_count: totalSkippedCount,
        failed_count: totalFailedCount + 1,
        synced_comment_ids: allSyncedCommentIds,
        ticket_results: ticketResults,
        errors: [...globalErrors, `Global Error: ${error.message}`],
      };
    }
  }

  /**
   * Sync comments from a single Zendesk ticket
   */
  private async syncSingleTicketComments(
    ticketId: number,
    syncDto: SyncZendeskCommentsDto,
    user: UserContext,
  ): Promise<{
    ticket_id: number;
    synced: number;
    skipped: number;
    failed: number;
    synced_comment_ids?: number[];
    errors?: string[];
  }> {
    let syncedCount = 0;
    let skippedCount = 0;
    let failedCount = 0;
    const syncedCommentIds: number[] = [];
    const errors: string[] = [];

    try {
      // Fetch comments from Zendesk API
      const zendeskComments = await this.fetchZendeskTicketComments(ticketId);

      // Try to find associated reservation if ticket has reservation ID
      let reservationId: string | null = null;
      if (syncDto.reservation_id) {
        reservationId = syncDto.reservation_id;
      } else {
        // Try to extract reservation ID from ticket subject or custom fields
        reservationId = await this.extractReservationIdFromTicket(ticketId);
      }

      // Process each comment
      for (const zendeskComment of zendeskComments) {
        try {
          // Skip public comments unless specifically requested
          if (zendeskComment.public && !syncDto.include_public) {
            skippedCount++;
            continue;
          }

          // Check if comment already exists (unless force resync)
          if (!syncDto.force_resync) {
            const existingComment = await this.commentRepository.findOne({
              where: {
                zendesk_ticket_id: ticketId.toString(),
                zendesk_comment_id: zendeskComment.id.toString(),
                deleted_at: IsNull(),
              },
            });

            if (existingComment) {
              skippedCount++;
              continue;
            }
          }

          // Create new comment from Zendesk data
          const comment = new Comment();
          comment.content = zendeskComment.body || '';
          comment.comment_type = zendeskComment.public
            ? CommentType.ZENDESK_PUBLIC
            : CommentType.ZENDESK_INTERNAL;
          comment.reservation_id = reservationId;
          comment.zendesk_ticket_id = ticketId.toString();
          comment.zendesk_comment_id = zendeskComment.id.toString();
          comment.user_name = zendeskComment.author_name || 'Zendesk User';
          comment.user_email =
            zendeskComment.author_email || 'zendesk@system.com';
          comment.user_id = 0; // System user for Zendesk comments
          comment.created_at = new Date(zendeskComment.created_at);
          comment.updated_at = zendeskComment.updated_at
            ? new Date(zendeskComment.updated_at)
            : new Date(zendeskComment.created_at); // Fallback to created_at if updated_at is missing

          const savedComment = await this.commentRepository.save(comment);
          syncedCommentIds.push(savedComment.id);
          syncedCount++;

          this.logger.log(
            `Synced Zendesk comment ${zendeskComment.id} as comment ${savedComment.id}`,
          );
        } catch (error) {
          this.logger.error(
            `Failed to sync Zendesk comment ${zendeskComment.id}:`,
            error,
          );
          errors.push(`Comment ${zendeskComment.id}: ${error.message}`);
          failedCount++;
        }
      }

      return {
        ticket_id: ticketId,
        synced: syncedCount,
        skipped: skippedCount,
        failed: failedCount,
        synced_comment_ids: syncedCommentIds,
        errors: errors.length > 0 ? errors : undefined,
      };
    } catch (error) {
      this.logger.error(
        `Failed to sync Zendesk comments for ticket ${ticketId}:`,
        error,
      );
      return {
        ticket_id: ticketId,
        synced: syncedCount,
        skipped: skippedCount,
        failed: failedCount + 1,
        synced_comment_ids: syncedCommentIds,
        errors: [`Failed to fetch ticket: ${error.message}`],
      };
    }
  }

  /**
   * Get all available ticket IDs for sync_all mode
   */
  private async getAllAvailableTicketIds(user: UserContext): Promise<number[]> {
    try {
      // Get tickets from our existing synced comments
      const syncedTickets = await this.commentRepository
        .createQueryBuilder('comment')
        .select('DISTINCT comment.zendesk_ticket_id', 'ticket_id')
        .where('comment.zendesk_ticket_id IS NOT NULL')
        .andWhere('comment.deleted_at IS NULL')
        .getRawMany();

      const ticketIds = syncedTickets
        .map((row) => parseInt(row.ticket_id))
        .filter((id) => !isNaN(id));

      // Also try to get tickets from Zendesk API for recent reservations
      const recentTickets = await this.getRecentZendeskTicketIds();

      // Combine and deduplicate
      const allTicketIds = [...new Set([...ticketIds, ...recentTickets])];

      this.logger.log(`Found ${allTicketIds.length} tickets for sync_all mode`);
      return allTicketIds;
    } catch (error) {
      this.logger.error('Failed to get all available ticket IDs:', error);
      return [];
    }
  }

  /**
   * Get recent Zendesk ticket IDs from API
   */
  private async getRecentZendeskTicketIds(): Promise<number[]> {
    // This is a placeholder - you would implement actual Zendesk API call here
    // to search for recent tickets based on your criteria
    return [];
  }

  /**
   * Handle Zendesk webhook for new internal notes
   */
  async handleZendeskWebhook(webhookDto: ZendeskWebhookDto): Promise<void> {
    this.logger.log(
      `Processing Zendesk webhook for ticket ${webhookDto.ticket_id}, comment ${webhookDto.comment_id}`,
    );

    // Skip public comments (only process internal notes by default)
    if (webhookDto.is_public) {
      this.logger.debug(`Skipping public comment ${webhookDto.comment_id}`);
      return;
    }

    // Check if comment already exists
    const existing = await this.commentRepository.findOne({
      where: {
        zendesk_comment_id: webhookDto.comment_id.toString(),
        deleted_at: IsNull(),
      },
    });

    if (existing) {
      this.logger.debug(
        `Zendesk comment ${webhookDto.comment_id} already exists`,
      );
      return;
    }

    // Try to extract reservation ID from the ticket
    let reservationId: string | null = null;
    try {
      reservationId = await this.extractReservationIdFromTicket(
        webhookDto.ticket_id,
      );
    } catch (error) {
      this.logger.warn(
        `Failed to extract reservation ID for ticket ${webhookDto.ticket_id}:`,
        error.message,
      );
    }

    // Create comment from Zendesk data
    const now = new Date();
    const comment = this.commentRepository.create({
      content: webhookDto.body || 'No content provided',
      reservation_id: reservationId,
      user_id: 0, // System user for Zendesk comments
      user_email: webhookDto.author_email || 'zendesk@system.com',
      user_name: webhookDto.author_name || 'Zendesk User',
      comment_type: webhookDto.is_public
        ? CommentType.ZENDESK_PUBLIC
        : CommentType.ZENDESK_INTERNAL,
      zendesk_ticket_id: webhookDto.ticket_id.toString(),
      zendesk_comment_id: webhookDto.comment_id.toString(),
      created_at: webhookDto.created_at ? new Date(webhookDto.created_at) : now,
      updated_at: webhookDto.updated_at ? new Date(webhookDto.updated_at) : now,
    });

    const savedComment = await this.commentRepository.save(comment);

    this.logger.log(
      `Zendesk comment synced via webhook: ${savedComment.id} from ticket ${webhookDto.ticket_id}${reservationId ? ` (linked to reservation ${reservationId})` : ''}`,
    );
  }

  /**
   * Get all distinct Zendesk tickets for confirmed reservations
   */
  async getZendeskTickets(
    dto: GetZendeskTicketsDto,
    user: UserContext,
  ): Promise<ZendeskTicketsResponseDto> {
    this.logger.log(
      `Fetching Zendesk tickets for user ${user.email} with status ${dto.status}`,
    );

    try {
      // Build query with optional search
      let reservationQuery = `
        SELECT DISTINCT 
          r.reservation_id,
          r.reservation_status,
          r.date_from,
          r.date_to,
          r.zendesk_channel_ticket_id,
          r.guest_email,
          r.name,
          r.sur_name
        FROM reservations r
        WHERE r.reservation_status IN ('Confirmed','Active','confirmed', 'active', 'request', 'inquiry') 
        AND r.zendesk_channel_ticket_id IS NOT NULL
      `;

      const queryParams: any[] = [];

      // Add search functionality with % wildcards
      if (dto.search) {
        reservationQuery += ` AND (
          r.reservation_id LIKE ? OR 
          r.zendesk_channel_ticket_id LIKE ? OR 
          r.name LIKE ? OR 
          r.sur_name LIKE ? OR
          CONCAT(r.name, ' ', r.sur_name) LIKE ?
        )`;
        const searchTerm = `%${dto.search}%`;
        queryParams.push(
          searchTerm,
          searchTerm,
          searchTerm,
          searchTerm,
          searchTerm,
        );
      }

      reservationQuery += `
        ORDER BY r.date_from DESC
        LIMIT ? OFFSET ?
      `;

      queryParams.push(dto.limit || 100, dto.offset || 0);

      const reservations = await this.dataSource.query(
        reservationQuery,
        queryParams,
      );

      if (reservations.length === 0) {
        return {
          tickets: [],
          total: 0,
        };
      }
      const results = reservations.map((row) => ({
        ticket_id: row.zendesk_channel_ticket_id,
        reservation_id: row.reservation_id,
        subject: 'Reservation Support', // Default subject for reservation tickets
        status: row.reservation_status.toLowerCase(),
        created_at: row.date_from, // Using check-in date as created_at
        comment_count: 0, // Default for reservation tickets
        guest_name:
          row.name && row.sur_name
            ? `${row.name} ${row.sur_name}`.trim()
            : row.name || row.sur_name || null,
        checkin_date: row.date_from,
        checkout_date: row.date_to,
      }));

      // Get tickets from our synced comments that have reservation links
      const syncedTickets = await this.getSyncedZendeskTickets(dto);

      // Combine reservation tickets and synced tickets
      const allTickets = [...results, ...syncedTickets];
      const uniqueTickets = this.deduplicateTickets(allTickets);

      // Sort by creation date (newest first)
      uniqueTickets.sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      );

      return {
        tickets: uniqueTickets.slice(0, dto.limit || 100),
        total: uniqueTickets.length,
      };
    } catch (error) {
      this.logger.error(`Failed to fetch Zendesk tickets:`, error);
      return {
        tickets: [],
        total: 0,
      };
    }
  }

  /**
   * Get comments synced from Zendesk ticket
   */
  async getZendeskComments(
    dto: GetZendeskCommentsDto,
  ): Promise<CommentsResponseDto> {
    const queryBuilder = this.commentRepository
      .createQueryBuilder('comment')
      .where('comment.deleted_at IS NULL')
      .andWhere('comment.zendesk_ticket_id = :ticket_id', {
        ticket_id: dto.ticket_id,
      })
      .orderBy('comment.created_at', 'ASC');

    const total = await queryBuilder.getCount();

    const comments = await queryBuilder
      .skip(dto.offset || 0)
      .take(dto.limit || 50)
      .getMany();

    return {
      comments: comments.map((comment) => this.mapToDto(comment)),
      total,
      count: comments.length,
      page: Math.floor((dto.offset || 0) / (dto.limit || 50)) + 1,
      offset: dto.offset || 0,
      limit: dto.limit || 50,
    };
  }

  // Private helper methods

  private mapToDto(comment: Comment): CommentDto {
    return {
      id: comment.id,
      content: comment.content,
      reservation_id: comment.reservation_id,
      parent_type: ParentType.GENERAL, // Default for old comments table
      link_id: comment.reservation_id || null, // Use reservation_id as link_id for old comments
      user_id: comment.user_id,
      user_email: comment.user_email,
      comment_type: comment.comment_type,
      is_pinned: comment.is_pinned,
      created_at: comment.created_at,
      updated_at: comment.updated_at,
      deleted_at: comment.deleted_at,
    };
  }

  private mapTaskCommentToDto(comment: any): CommentDto {
    return {
      id: comment.id,
      content: comment.content,
      parent_type: comment.parent_type,
      link_id: comment.link_id,
      user_id: comment.user_id,
      user_email: comment.user_email,
      comment_type: comment.comment_type,
      is_pinned: comment.is_pinned,
      created_at: comment.created_at,
      updated_at: comment.updated_at,
      deleted_at: comment.deleted_at,
      // For backward compatibility, map link_id to reservation_id when parent_type is reservation
      reservation_id:
        comment.parent_type === ParentType.RESERVATION
          ? comment.link_id
          : undefined,
    };
  }

  private async validateReservationAccess(
    reservationId: string,
    user: UserContext,
  ): Promise<void> {
    // TODO: Implement reservation access validation
    // This should check if the user has access to the reservation
    // For now, we'll allow all access
    this.logger.debug(
      `Validating reservation access for ${reservationId} by user ${user.email}`,
    );
  }

  private isAdmin(user: UserContext): boolean {
    return user.role === 'admin' || user.role === 'Admin';
  }

  private async invalidateCommentCaches(comment: Comment): Promise<void> {
    // TODO: Implement cache invalidation logic
    // This should invalidate Redis caches for:
    // - Recent comments for the reservation
    // - AI summaries that might include this comment
    this.logger.debug(`Invalidating caches for comment ${comment.id}`);
  }

  private async getCachedSummary(
    generateDto: GenerateAiSummaryDto,
  ): Promise<AiSummaryResponseDto | null> {
    const queryBuilder = this.aiSummaryRepository
      .createQueryBuilder('summary')
      .where('summary.expires_at > :now', { now: new Date() });

    if (generateDto.reservation_id) {
      queryBuilder.andWhere('summary.reservation_id = :reservation_id', {
        reservation_id: generateDto.reservation_id,
      });
    } else {
      queryBuilder.andWhere('summary.reservation_id IS NULL');
    }

    if (generateDto.user_id) {
      queryBuilder.andWhere('summary.user_id = :user_id', {
        user_id: generateDto.user_id,
      });
    } else {
      queryBuilder.andWhere('summary.user_id IS NULL');
    }

    const cached = await queryBuilder
      .orderBy('summary.created_at', 'DESC')
      .getOne();

    if (!cached) {
      return null;
    }

    return {
      summary: cached.summary_content,
      comment_count: cached.comment_count,
      date_range_start: cached.date_range_start,
      date_range_end: cached.date_range_end,
      include_types: cached.include_types as CommentType[],
      metadata: cached.metadata,
      generated_at: cached.created_at,
      from_cache: true,
      expires_at: cached.expires_at,
    };
  }

  private async cacheSummary(data: {
    reservation_id?: string;
    user_id?: number;
    summary_content: string;
    comment_count: number;
    date_range_start: Date;
    date_range_end: Date;
    include_types?: CommentType[];
  }): Promise<CommentAiSummary> {
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 24); // Cache for 24 hours

    const summary = this.aiSummaryRepository.create({
      ...data,
      expires_at: expiresAt,
    });

    return await this.aiSummaryRepository.save(summary);
  }

  private async callAiSummaryService(comments: Comment[]): Promise<string> {
    try {
      // Prepare comments data for AI service
      const commentsText = comments
        .map((comment) => {
          const timestamp = comment.created_at.toLocaleString();
          const user =
            comment.user_name || comment.user_email || 'Unknown User';
          const reservationInfo = comment.reservation_id
            ? ` (Reservation: ${comment.reservation_id})`
            : ' (General Comment)';
          return `[${timestamp}] ${user}${reservationInfo}: ${comment.content}`;
        })
        .join('\n\n');

      const totalComments = comments.length;
      const uniqueUsers = new Set(comments.map((c) => c.user_email)).size;
      const reservationComments = comments.filter(
        (c) => c.reservation_id,
      ).length;
      const generalComments = comments.filter((c) => !c.reservation_id).length;
      const dateRange =
        comments.length > 0
          ? `${comments[comments.length - 1]?.created_at.toDateString()} to ${comments[0]?.created_at.toDateString()}`
          : 'No date range';

      const prompt = `You are analyzing comments from a property management system. Please provide a comprehensive summary in markdown format with bullet points.

Comments to analyze:
${commentsText}

Context:
- Total comments: ${totalComments}
- Unique users: ${uniqueUsers}
- Comments attached to reservations: ${reservationComments}
- General comments: ${generalComments}
- Date range: ${dateRange}

Please provide a summary in the following markdown format:

## Comments Summary (${dateRange})

### Overview
- **Total Comments:** ${totalComments}
- **Active Users:** ${uniqueUsers}
- **Reservation-Related:** ${reservationComments}
- **General Comments:** ${generalComments}

### Key Topics & Activities
[Analyze the comments and provide 3-5 bullet points of the main topics, issues, or activities discussed]

### Notable Items
[Highlight any urgent issues, important updates, or action items mentioned]

### User Activity
[Brief summary of which users were most active and what they focused on]

Focus on property management aspects like reservations, maintenance, guest issues, operational updates, etc. Keep it concise but informative.`;

      const response = await firstValueFrom(
        this.httpService.post(
          'https://api.openai.com/v1/chat/completions',
          {
            model: 'gpt-4o-mini',
            messages: [
              {
                role: 'system',
                content:
                  'You are an AI assistant specialized in summarizing property management and reservation-related comments. Provide clear, structured summaries in markdown format.',
              },
              {
                role: 'user',
                content: prompt,
              },
            ],
            max_tokens: 800,
            temperature: 0.3,
          },
          {
            headers: {
              Authorization: `Bearer ${keys.openAI.apiKey}`,
              'Content-Type': 'application/json',
            },
            timeout: 30000,
          },
        ),
      );

      const aiSummary = response.data.choices?.[0]?.message?.content;
      if (aiSummary) {
        return aiSummary.trim();
      } else {
        throw new Error('No summary returned from OpenAI');
      }
    } catch (error) {
      this.logger.error('Failed to generate AI summary:', error.message);

      // Fallback: Generate a structured markdown summary
      const totalComments = comments.length;
      const uniqueUsers = new Set(comments.map((c) => c.user_email)).size;
      const reservationComments = comments.filter(
        (c) => c.reservation_id,
      ).length;
      const generalComments = comments.filter((c) => !c.reservation_id).length;
      const dateRange =
        comments.length > 0
          ? `${comments[comments.length - 1]?.created_at.toDateString()} to ${comments[0]?.created_at.toDateString()}`
          : 'No date range';

      return `## Comments Summary (${dateRange})

### Overview
- **Total Comments:** ${totalComments}
- **Active Users:** ${uniqueUsers}
- **Reservation-Related:** ${reservationComments}
- **General Comments:** ${generalComments}

### Status
- ⚠️ AI processing temporarily unavailable
- Manual review of comments recommended

### Recent Activity
${comments
  .slice(0, 3)
  .map((c) => {
    const user = c.user_name || c.user_email || 'Unknown User';
    const type = c.reservation_id
      ? `Reservation ${c.reservation_id}`
      : 'General';
    return `- **${user}** (${type}): ${c.content.substring(0, 100)}${c.content.length > 100 ? '...' : ''}`;
  })
  .join('\n')}`;
    }
  }

  /**
   * Fetch comments from Zendesk API for a specific ticket
   */
  private async fetchZendeskTicketComments(ticketId: number): Promise<any[]> {
    const subdomain = process.env.ZENDESK_SUBDOMAIN;
    const email = process.env.ZENDESK_EMAIL;
    const apiToken = process.env.ZENDESK_API_TOKEN;

    if (!subdomain || !email || !apiToken) {
      throw new Error('Zendesk credentials are not configured');
    }

    const zendeskBaseUrl = `https://${subdomain}.zendesk.com/api/v2`;
    const auth = Buffer.from(`${email}/token:${apiToken}`).toString('base64');

    const headers = {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    };

    try {
      // Fetch ticket comments from Zendesk API
      const response = await firstValueFrom(
        this.httpService.get(
          `${zendeskBaseUrl}/tickets/${ticketId}/comments.json`,
          {
            headers,
            timeout: 30000,
          },
        ),
      );

      const comments = response.data.comments || [];

      // Fetch user information for comment authors
      const userIds = [
        ...new Set(comments.map((c) => c.author_id).filter(Boolean)),
      ] as number[];
      const users = await this.fetchZendeskUsers(userIds);
      const userMap = new Map(users.map((u) => [u.id, u]));

      // Enrich comments with user information
      return comments.map((comment) => {
        const author = userMap.get(comment.author_id);
        return {
          ...comment,
          author_email: author?.email || 'unknown@zendesk.com',
          author_name: author?.name || 'Zendesk User',
        };
      });
    } catch (error) {
      this.logger.error(
        `Failed to fetch Zendesk comments for ticket ${ticketId}:`,
        error,
      );
      throw new Error(`Zendesk API error: ${error.message}`);
    }
  }

  /**
   * Fetch user information from Zendesk API
   */
  private async fetchZendeskUsers(userIds: number[]): Promise<any[]> {
    if (userIds.length === 0) return [];

    const subdomain = process.env.ZENDESK_SUBDOMAIN;
    const email = process.env.ZENDESK_EMAIL;
    const apiToken = process.env.ZENDESK_API_TOKEN;

    const zendeskBaseUrl = `https://${subdomain}.zendesk.com/api/v2`;
    const auth = Buffer.from(`${email}/token:${apiToken}`).toString('base64');

    const headers = {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    };

    try {
      // Batch fetch users (Zendesk allows up to 100 users per request)
      const userIdsString = userIds.join(',');
      const response = await firstValueFrom(
        this.httpService.get(
          `${zendeskBaseUrl}/users/show_many.json?ids=${userIdsString}`,
          {
            headers,
            timeout: 30000,
          },
        ),
      );

      return response.data.users || [];
    } catch (error) {
      this.logger.warn(`Failed to fetch Zendesk users:`, error.message);
      return [];
    }
  }

  /**
   * Extract reservation ID from Zendesk ticket subject or custom fields
   */
  private async extractReservationIdFromTicket(
    ticketId: number,
  ): Promise<string | null> {
    const subdomain = process.env.ZENDESK_SUBDOMAIN;
    const email = process.env.ZENDESK_EMAIL;
    const apiToken = process.env.ZENDESK_API_TOKEN;

    const zendeskBaseUrl = `https://${subdomain}.zendesk.com/api/v2`;
    const auth = Buffer.from(`${email}/token:${apiToken}`).toString('base64');

    const headers = {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    };

    try {
      // Fetch ticket details
      const response = await firstValueFrom(
        this.httpService.get(`${zendeskBaseUrl}/tickets/${ticketId}.json`, {
          headers,
          timeout: 30000,
        }),
      );

      const ticket = response.data.ticket;
      if (!ticket) return null;

      // Try to extract reservation ID from subject
      const subject = ticket.subject || '';
      const reservationIdMatch = subject.match(
        /(?:reservation|res|booking)[\s#:]*([A-Za-z0-9-]+)/i,
      );
      if (reservationIdMatch) {
        return reservationIdMatch[1];
      }

      // Try to extract from custom fields (you can configure a specific field ID if needed)
      const customFields = ticket.custom_fields || [];
      // Look for common custom field patterns that might contain reservation IDs
      const reservationField = customFields.find(
        (field) =>
          field.value && String(field.value).match(/^[A-Za-z0-9-]{3,}$/), // Simple alphanumeric pattern, at least 3 chars
      );

      if (reservationField) {
        return String(reservationField.value);
      }

      // Try to extract from description
      const description = ticket.description || '';
      const descriptionMatch = description.match(
        /(?:reservation|res|booking)[\s#:]*([A-Za-z0-9-]+)/i,
      );
      if (descriptionMatch) {
        return descriptionMatch[1];
      }

      return null;
    } catch (error) {
      this.logger.warn(
        `Failed to extract reservation ID from ticket ${ticketId}:`,
        error.message,
      );
      return null;
    }
  }

  /**
   * Get synced Zendesk tickets from our database with guest info and search
   */
  private async getSyncedZendeskTickets(
    dto: GetZendeskTicketsDto,
  ): Promise<any[]> {
    try {
      let query = `
        SELECT DISTINCT 
          c.zendesk_ticket_id as ticket_id,
          c.reservation_id,
          'Unknown Subject' as subject,
          'open' as status,
          MIN(c.created_at) as created_at,
          COUNT(c.id) as comment_count,
          r.name as guest_first_name,
          r.sur_name as guest_last_name,
          r.date_from as check_in_date,
          r.date_to as check_out_date
        FROM comments c
        LEFT JOIN reservations r ON c.reservation_id = r.reservation_id
        WHERE c.zendesk_ticket_id IS NOT NULL 
        AND c.deleted_at IS NULL
      `;

      const queryParams: any[] = [];

      // Add search functionality
      if (dto.search) {
        query += ` AND (
          c.zendesk_ticket_id LIKE ? OR
          c.reservation_id LIKE ? OR
          r.name LIKE ? OR
          r.sur_name LIKE ? OR
          CONCAT(r.name, ' ', r.sur_name) LIKE ?
        )`;
        const searchTerm = `%${dto.search}%`;
        queryParams.push(
          searchTerm,
          searchTerm,
          searchTerm,
          searchTerm,
          searchTerm,
        );
      }

      query += `
        GROUP BY c.zendesk_ticket_id, c.reservation_id, r.name, r.sur_name, r.date_from, r.date_to
        ORDER BY MIN(c.created_at) DESC
        LIMIT ? OFFSET ?
      `;

      queryParams.push(dto.limit || 100, dto.offset || 0);

      const results = await this.dataSource.query(query, queryParams);

      return results.map((row) => ({
        ticket_id: row.ticket_id,
        reservation_id: row.reservation_id,
        subject: row.subject,
        status: row.status,
        created_at: row.created_at,
        comment_count: parseInt(row.comment_count) || 0,
        guest_name:
          row.guest_first_name && row.guest_last_name
            ? `${row.guest_first_name} ${row.guest_last_name}`.trim()
            : row.guest_first_name || row.guest_last_name || null,
        check_in_date: row.check_in_date,
        check_out_date: row.check_out_date,
      }));
    } catch (error) {
      this.logger.error('Failed to get synced Zendesk tickets:', error);
      return [];
    }
  }

  /**
   * Deduplicate tickets by ticket_id
   */
  private deduplicateTickets(tickets: any[]): any[] {
    const seen = new Set();
    return tickets.filter((ticket) => {
      if (seen.has(ticket.ticket_id)) {
        return false;
      }
      seen.add(ticket.ticket_id);
      return true;
    });
  }

  /**
   * Get all distinct comment tags with usage counts
   * This is used for tag selection dropdowns in the UI
   */
  async getCommentTagOptions(): Promise<CommentTagOptionsResponseDto> {
    const query = `
      SELECT 
        JSON_UNQUOTE(JSON_EXTRACT(tags, CONCAT('$[', numbers.n, ']'))) as tag,
        COUNT(*) as count
      FROM task_comments
      CROSS JOIN (
        SELECT 0 as n UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 
        UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9
      ) numbers
      WHERE JSON_LENGTH(tags) > numbers.n
        AND JSON_UNQUOTE(JSON_EXTRACT(tags, CONCAT('$[', numbers.n, ']'))) IS NOT NULL
        AND JSON_UNQUOTE(JSON_EXTRACT(tags, CONCAT('$[', numbers.n, ']'))) <> ''
        AND deleted_at IS NULL
      GROUP BY tag
      ORDER BY count DESC, tag ASC
    `;

    try {
      const result = await this.dataSource.query(query);
      const tags = result.map((row: any) => ({
        value: row.tag,
        label: row.tag,
        count: parseInt(row.count) || 0,
      }));

      return { tags };
    } catch (error) {
      this.logger.error('Failed to get comment tag options:', error);
      return { tags: [] };
    }
  }
}
