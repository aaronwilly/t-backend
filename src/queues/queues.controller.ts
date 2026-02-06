import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  Query,
  Logger,
  Delete,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBody } from '@nestjs/swagger';
import { NotificationQueueService } from './services/notification-queue.service';
import { PricingSyncQueueService } from './services/pricing-sync-queue.service';
import { AiClassificationQueueService } from './services/ai-classification-queue.service';
import { RedisService } from '../redis/redis.service';

@ApiTags('Queues')
@Controller('queues')
export class QueuesController {
  private readonly logger = new Logger(QueuesController.name);

  constructor(
    private readonly notificationQueueService: NotificationQueueService,
    private readonly pricingSyncQueueService: PricingSyncQueueService,
    private readonly aiClassificationQueueService: AiClassificationQueueService,
    private readonly redisService: RedisService,
  ) {}

  @Get('health')
  @ApiOperation({ summary: 'Check queue and Redis health' })
  @ApiResponse({ status: 200, description: 'Health check results' })
  async healthCheck() {
    const redisHealth = await this.redisService.ping();
    const notificationStats =
      await this.notificationQueueService.getQueueStats();
    const pricingSyncStats = await this.pricingSyncQueueService.getQueueStats();
    const aiClassificationStats =
      await this.aiClassificationQueueService.getQueueStats();

    return {
      redis: { healthy: redisHealth },
      queues: {
        notification: notificationStats,
        pricingSync: pricingSyncStats,
        aiClassification: aiClassificationStats,
      },
      timestamp: new Date().toISOString(),
    };
  }

  // Notification Queue Examples
  @Post('notification/slack')
  @ApiOperation({ summary: 'Send Slack notification' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        userId: { type: 'string', example: 'user123' },
        title: { type: 'string', example: 'New Task Assigned' },
        message: {
          type: 'string',
          example: 'You have been assigned a new cleaning task',
        },
        channels: {
          type: 'array',
          items: { type: 'string' },
          example: ['general', 'tasks'],
        },
      },
    },
  })
  async sendSlackNotification(@Body() data: any) {
    const job = await this.notificationQueueService.sendSlackNotification(
      data.userId,
      data.title,
      data.message,
      data.channels,
      data.priority || 5,
    );
    return { jobId: job.id, message: 'Slack notification queued successfully' };
  }

  @Post('notification/webhook')
  @ApiOperation({ summary: 'Send webhook notification' })
  async sendWebhookNotification(@Body() data: any) {
    const job = await this.notificationQueueService.sendWebhookNotification(
      data.userId,
      data.webhookUrl,
      data.title,
      data.message,
      data.data,
      data.priority || 3,
    );
    return {
      jobId: job.id,
      message: 'Webhook notification queued successfully',
    };
  }

  // Pricing Sync Queue Examples
  @Post('pricing/sync/:listingId')
  @ApiOperation({ summary: 'Sync pricing for a listing' })
  async syncListingPricing(
    @Param('listingId') listingId: string,
    @Body() data: { userEmail: string; metadata?: any; priority?: number },
  ) {
    const job = await this.pricingSyncQueueService.syncListingPricing(
      listingId,
      data.userEmail,
      data.metadata,
      data.priority || 5,
    );
    return { jobId: job.id, message: 'Pricing sync queued successfully' };
  }

  @Post('pricing/los/:listingId')
  @ApiOperation({ summary: 'Create LOS records for a listing' })
  async createLosRecords(
    @Param('listingId') listingId: string,
    @Body()
    data: { userEmail: string; data: any; metadata?: any; priority?: number },
  ) {
    const job = await this.pricingSyncQueueService.createLosRecords(
      listingId,
      data.userEmail,
      data.data,
      data.metadata,
      data.priority || 8,
    );
    return { jobId: job.id, message: 'LOS creation queued successfully' };
  }

  @Get('pricing/status/:listingId')
  @ApiOperation({ summary: 'Get pricing sync status for a listing' })
  async getListingProcessingStatus(@Param('listingId') listingId: string) {
    return await this.pricingSyncQueueService.getListingProcessingStatus(
      listingId,
    );
  }

  // Redis Cache Examples
  @Post('cache/set')
  @ApiOperation({ summary: 'Set a value in Redis cache' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        key: { type: 'string', example: 'user:123:profile' },
        value: { type: 'string', example: 'John Doe' },
        ttl: { type: 'number', example: 3600 },
      },
    },
  })
  async setCacheValue(
    @Body() data: { key: string; value: string; ttl?: number },
  ) {
    const success = await this.redisService.set(data.key, data.value, data.ttl);
    return {
      success,
      message: success ? 'Value cached successfully' : 'Failed to cache value',
    };
  }

  @Get('cache/get/:key')
  @ApiOperation({ summary: 'Get a value from Redis cache' })
  async getCacheValue(@Param('key') key: string) {
    const value = await this.redisService.get(key);
    return { key, value, found: value !== null };
  }

  @Post('cache/user-rating')
  @ApiOperation({ summary: 'Cache user rating' })
  async cacheUserRating(
    @Body() data: { userId: string; rating: number; ttl?: number },
  ) {
    const success = await this.redisService.cacheUserRating(
      data.userId,
      data.rating,
      data.ttl,
    );
    return {
      success,
      message: success
        ? 'User rating cached successfully'
        : 'Failed to cache rating',
    };
  }

  @Get('cache/user-rating/:userId')
  @ApiOperation({ summary: 'Get cached user rating' })
  async getUserRating(@Param('userId') userId: string) {
    const rating = await this.redisService.getUserRating(userId);
    return { userId, rating, found: rating !== null };
  }

  // Queue Management
  @Post('queues/clean')
  @ApiOperation({
    summary: 'Clean all queues (remove old completed/failed jobs)',
  })
  async cleanQueues(@Query('grace') grace?: string) {
    const graceMs = grace ? parseInt(grace) * 1000 : 24 * 60 * 60 * 1000; // Default 24 hours

    await Promise.all([
      this.notificationQueueService.cleanQueue(graceMs),
      this.aiClassificationQueueService.cleanQueue(graceMs),
    ]);

    return { message: 'All queues cleaned successfully' };
  }

  // AI Classification Queue Endpoints
  @Post('ai-classification/schedule/:ticketId')
  @ApiOperation({ summary: 'Schedule AI classification for a ticket' })
  async scheduleAiClassification(@Param('ticketId') ticketId: string) {
    const job = await this.aiClassificationQueueService.scheduleClassification(
      parseInt(ticketId),
    );
    return {
      jobId: job.id,
      ticketId: parseInt(ticketId),
      message: 'AI classification scheduled successfully',
    };
  }

  @Delete('ai-classification/cancel/:ticketId')
  @ApiOperation({ summary: 'Cancel AI classification for a ticket' })
  async cancelAiClassification(@Param('ticketId') ticketId: string) {
    const cancelled =
      await this.aiClassificationQueueService.cancelClassificationForTicket(
        parseInt(ticketId),
      );
    return {
      ticketId: parseInt(ticketId),
      cancelled,
      message: cancelled
        ? 'AI classification cancelled successfully'
        : 'No pending classification found for this ticket',
    };
  }

  @Get('ai-classification/status/:ticketId')
  @ApiOperation({ summary: 'Get AI classification status for a ticket' })
  async getAiClassificationStatus(@Param('ticketId') ticketId: string) {
    const details =
      await this.aiClassificationQueueService.getJobDetailsForTicket(
        parseInt(ticketId),
      );
    return {
      ticketId: parseInt(ticketId),
      job: details,
    };
  }

  @Get('ai-classification/pending')
  @ApiOperation({ summary: 'Get all pending AI classifications' })
  async getPendingAiClassifications() {
    const jobs = await this.aiClassificationQueueService.getPendingJobs();
    return {
      count: jobs.length,
      jobs,
    };
  }

  @Get('ai-classification/stats')
  @ApiOperation({ summary: 'Get AI classification queue statistics' })
  async getAiClassificationStats() {
    return await this.aiClassificationQueueService.getQueueStats();
  }
}
