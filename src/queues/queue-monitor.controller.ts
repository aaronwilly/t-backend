import {
  Controller,
  Get,
  Param,
  Query,
  Logger,
  Delete,
  Post,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { NotificationQueueService } from './services/notification-queue.service';
import { PricingSyncQueueService } from './services/pricing-sync-queue.service';
import { RedisService } from '../redis/redis.service';

@ApiTags('Queue Monitor')
@Controller('queue-monitor')
export class QueueMonitorController {
  private readonly logger = new Logger(QueueMonitorController.name);

  constructor(
    private readonly notificationQueueService: NotificationQueueService,
    private readonly pricingSyncQueueService: PricingSyncQueueService,
    private readonly redisService: RedisService,
  ) {}

  @Get('overview')
  @ApiOperation({ summary: 'Get overview of all queues' })
  @ApiResponse({ status: 200, description: 'Queue overview with statistics' })
  async getQueueOverview() {
    const [notificationStats, pricingSyncStats, redisHealth] =
      await Promise.all([
        this.notificationQueueService.getQueueStats(),
        this.pricingSyncQueueService.getQueueStats(),
        this.redisService.ping(),
      ]);

    const totalJobs = {
      waiting: notificationStats.waiting + pricingSyncStats.waiting,
      active: notificationStats.active + pricingSyncStats.active,
      completed: notificationStats.completed + pricingSyncStats.completed,
      failed: notificationStats.failed + pricingSyncStats.failed,
      delayed: notificationStats.delayed + pricingSyncStats.delayed,
    };

    return {
      timestamp: new Date().toISOString(),
      redis: {
        healthy: redisHealth,
        info: await this.getRedisInfo(),
      },
      summary: {
        totalQueues: 2,
        totalJobs: Object.values(totalJobs).reduce(
          (sum, count) => sum + count,
          0,
        ),
        ...totalJobs,
      },
      queues: {
        notification: {
          name: 'notification',
          stats: notificationStats,
          health: this.getQueueHealth(notificationStats),
        },
        pricingSync: {
          name: 'pricing-sync',
          stats: pricingSyncStats,
          health: this.getQueueHealth(pricingSyncStats),
        },
      },
    };
  }

  @Get('queue/:queueName')
  @ApiOperation({ summary: 'Get detailed information about a specific queue' })
  @ApiParam({ name: 'queueName', enum: ['notification', 'pricing-sync'] })
  @ApiResponse({ status: 200, description: 'Detailed queue information' })
  async getQueueDetails(@Param('queueName') queueName: string) {
    let queueService: any;
    let queueDisplayName: string;

    switch (queueName.toLowerCase()) {
      case 'notification':
        queueService = this.notificationQueueService;
        queueDisplayName = 'Notification Queue';
        break;
      case 'pricing-sync':
      case 'pricing':
        queueService = this.pricingSyncQueueService;
        queueDisplayName = 'Pricing Sync Queue';
        break;
      default:
        throw new Error(`Unknown queue: ${queueName}`);
    }

    const stats = await queueService.getQueueStats();

    return {
      name: queueDisplayName,
      queueName: queueName,
      timestamp: new Date().toISOString(),
      stats,
      health: this.getQueueHealth(stats),
      recommendations: this.getQueueRecommendations(stats),
    };
  }

  @Get('jobs/:queueName/:status')
  @ApiOperation({ summary: 'Get jobs by queue and status' })
  @ApiParam({ name: 'queueName', enum: ['notification', 'pricing-sync'] })
  @ApiParam({
    name: 'status',
    enum: ['waiting', 'active', 'completed', 'failed', 'delayed', 'all'],
  })
  @ApiQuery({
    name: 'page',
    required: false,
    type: Number,
    description: 'Page number for pagination (default: 1)',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Number of jobs per page (default: 20, max: 100)',
  })
  @ApiResponse({
    status: 200,
    description: 'List of jobs with specified status',
  })
  async getJobsByStatus(
    @Param('queueName') queueName: string,
    @Param('status') status: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const pageNum = Math.max(1, parseInt(page) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 20));

    let queueService: any;

    switch (queueName.toLowerCase()) {
      case 'notification':
        queueService = this.notificationQueueService;
        break;
      case 'pricing-sync':
      case 'pricing':
        queueService = this.pricingSyncQueueService;
        break;
      default:
        throw new Error(`Unknown queue: ${queueName}`);
    }

    let jobs = [];

    // Handle 'all' status - fetch from all status types
    if (status.toLowerCase() === 'all') {
      const [waiting, active, completed, failed, delayed] = await Promise.all([
        queueService.getJobsByStatus('waiting', Number.MAX_SAFE_INTEGER),
        queueService.getJobsByStatus('active', Number.MAX_SAFE_INTEGER),
        queueService.getJobsByStatus('completed', Number.MAX_SAFE_INTEGER),
        queueService.getJobsByStatus('failed', Number.MAX_SAFE_INTEGER),
        queueService.getJobsByStatus('delayed', Number.MAX_SAFE_INTEGER),
      ]);

      jobs = [...waiting, ...active, ...completed, ...failed, ...delayed];
    } else {
      jobs = await queueService.getJobsByStatus(
        status,
        Number.MAX_SAFE_INTEGER,
      );
    }

    // Sort by timestamp (newest first)
    jobs.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

    // Calculate pagination
    const totalJobs = jobs.length;
    const totalPages = Math.ceil(totalJobs / limitNum);
    const startIndex = (pageNum - 1) * limitNum;
    const endIndex = startIndex + limitNum;
    const paginatedJobs = jobs.slice(startIndex, endIndex);

    return {
      queueName,
      status,
      pagination: {
        currentPage: pageNum,
        pageSize: limitNum,
        totalItems: totalJobs,
        totalPages: totalPages,
        hasNextPage: pageNum < totalPages,
        hasPreviousPage: pageNum > 1,
      },
      timestamp: new Date().toISOString(),
      jobs: paginatedJobs.map((job) => ({
        id: job.id,
        name: job.name,
        data: job.data,
        progress: job.progress,
        returnvalue: job.returnvalue,
        failedReason: job.failedReason,
        processedOn: job.processedOn,
        finishedOn: job.finishedOn,
        timestamp: job.timestamp,
        attemptsMade: job.attemptsMade,
        opts: {
          priority: job.opts.priority,
          delay: job.opts.delay,
          attempts: job.opts.attempts,
          removeOnComplete: job.opts.removeOnComplete,
          removeOnFail: job.opts.removeOnFail,
        },
        state: job.state,
        duration:
          job.finishedOn && job.processedOn
            ? job.finishedOn - job.processedOn
            : null,
      })),
    };
  }

  @Get('job/:queueName/:jobId')
  @ApiOperation({ summary: 'Get detailed information about a specific job' })
  @ApiParam({ name: 'queueName', enum: ['notification', 'pricing-sync'] })
  @ApiParam({ name: 'jobId', type: String, description: 'Job ID' })
  @ApiResponse({
    status: 200,
    description: 'Detailed job information including payload',
  })
  async getJobDetails(
    @Param('queueName') queueName: string,
    @Param('jobId') jobId: string,
  ) {
    let queueService: any;

    switch (queueName.toLowerCase()) {
      case 'notification':
        queueService = this.notificationQueueService;
        break;
      case 'pricing-sync':
      case 'pricing':
        queueService = this.pricingSyncQueueService;
        break;
      default:
        throw new Error(`Unknown queue: ${queueName}`);
    }

    const jobDetails = await queueService.getJobDetails(jobId);

    if (!jobDetails) {
      return {
        error: 'Job not found',
        queueName,
        jobId,
        timestamp: new Date().toISOString(),
      };
    }

    return {
      queueName,
      jobId,
      timestamp: new Date().toISOString(),
      job: {
        id: jobDetails.id,
        name: jobDetails.name,
        data: jobDetails.data,
        progress: jobDetails.progress,
        returnvalue: jobDetails.returnvalue,
        failedReason: jobDetails.failedReason,
        processedOn: jobDetails.processedOn,
        finishedOn: jobDetails.finishedOn,
        timestamp: jobDetails.timestamp,
        attemptsMade: jobDetails.attemptsMade,
        opts: jobDetails.opts,
        state: jobDetails.state,
        duration:
          jobDetails.finishedOn && jobDetails.processedOn
            ? jobDetails.finishedOn - jobDetails.processedOn
            : null,
        age: Date.now() - jobDetails.timestamp,
      },
    };
  }

  @Get('search/:queueName')
  @ApiOperation({ summary: 'Search jobs by criteria with detailed payloads' })
  @ApiParam({ name: 'queueName', enum: ['notification', 'pricing-sync'] })
  @ApiQuery({
    name: 'userId',
    required: false,
    description: 'Filter by user ID (notification queue)',
  })
  @ApiQuery({
    name: 'type',
    required: false,
    description: 'Filter by notification type (notification queue)',
  })
  @ApiQuery({
    name: 'listingId',
    required: false,
    description: 'Filter by listing ID (pricing-sync queue)',
  })
  @ApiQuery({
    name: 'operation',
    required: false,
    description: 'Filter by operation (pricing-sync queue)',
  })
  @ApiQuery({
    name: 'userEmail',
    required: false,
    description: 'Filter by user email',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    description: 'Filter by job status',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Limit results (default: 20)',
  })
  @ApiResponse({
    status: 200,
    description: 'Search results with detailed job information',
  })
  async searchJobs(
    @Param('queueName') queueName: string,
    @Query('userId') userId?: string,
    @Query('type') type?: string,
    @Query('listingId') listingId?: string,
    @Query('operation') operation?: string,
    @Query('userEmail') userEmail?: string,
    @Query('status') status?: string,
    @Query('limit') limit?: string,
  ) {
    const jobLimit = parseInt(limit) || 20;
    let queueService: any;

    switch (queueName.toLowerCase()) {
      case 'notification':
        queueService = this.notificationQueueService;
        break;
      case 'pricing-sync':
      case 'pricing':
        queueService = this.pricingSyncQueueService;
        break;
      default:
        throw new Error(`Unknown queue: ${queueName}`);
    }

    const searchCriteria = {
      ...(userId && { userId }),
      ...(type && { type }),
      ...(listingId && { listingId }),
      ...(operation && { operation }),
      ...(userEmail && { userEmail }),
      ...(status && { status }),
      limit: jobLimit,
    };

    const jobs = await queueService.searchJobs(searchCriteria);

    return {
      queueName,
      searchCriteria,
      count: jobs.length,
      limit: jobLimit,
      timestamp: new Date().toISOString(),
      jobs: jobs.map((job) => ({
        id: job.id,
        name: job.name,
        data: job.data,
        progress: job.progress,
        returnvalue: job.returnvalue,
        failedReason: job.failedReason,
        processedOn: job.processedOn,
        finishedOn: job.finishedOn,
        timestamp: job.timestamp,
        attemptsMade: job.attemptsMade,
        opts: {
          priority: job.opts.priority,
          delay: job.opts.delay,
          attempts: job.opts.attempts,
        },
        state: job.state,
        duration:
          job.finishedOn && job.processedOn
            ? job.finishedOn - job.processedOn
            : null,
        age: Date.now() - job.timestamp,
      })),
    };
  }

  @Get('can-queue/:queueName/:listingId/:operation')
  @ApiOperation({
    summary:
      'Check if a property can be queued (no duplicates, respects cooldown)',
  })
  @ApiParam({ name: 'queueName', enum: ['pricing-sync'] })
  @ApiParam({
    name: 'listingId',
    type: String,
    description: 'Property/Listing ID',
  })
  @ApiParam({
    name: 'operation',
    enum: ['sync', 'update', 'bulk_update', 'los_create'],
  })
  @ApiQuery({
    name: 'cooldownMinutes',
    required: false,
    type: Number,
    description: 'Cooldown period in minutes (default: 30)',
  })
  @ApiResponse({ status: 200, description: 'Queue eligibility check result' })
  async canPropertyBeQueued(
    @Param('queueName') queueName: string,
    @Param('listingId') listingId: string,
    @Param('operation') operation: string,
    @Query('cooldownMinutes') cooldownMinutes?: string,
  ) {
    if (queueName.toLowerCase() !== 'pricing-sync') {
      throw new Error(
        'Queue eligibility check only supported for pricing-sync queue',
      );
    }

    const cooldown = parseInt(cooldownMinutes) || 30;
    const result = await this.pricingSyncQueueService.canPropertyBeQueued(
      listingId,
      operation,
      cooldown,
    );

    return {
      listingId,
      operation,
      cooldownMinutes: cooldown,
      timestamp: new Date().toISOString(),
      ...result,
    };
  }

  @Get('redis-info')
  @ApiOperation({ summary: 'Get Redis server information' })
  @ApiResponse({ status: 200, description: 'Redis server information' })
  async getRedisInfo() {
    const info = await this.redisService.info();
    const ping = await this.redisService.ping();

    if (!info) {
      return {
        healthy: ping,
        error: 'Could not retrieve Redis info',
      };
    }

    // Parse Redis info string into object
    const parsedInfo = this.parseRedisInfo(info);

    return {
      healthy: ping,
      timestamp: new Date().toISOString(),
      server: (parsedInfo as any)['Server'] || {},
      memory: (parsedInfo as any)['Memory'] || {},
      clients: (parsedInfo as any)['Clients'] || {},
      stats: (parsedInfo as any)['Stats'] || {},
      keyspace: (parsedInfo as any)['Keyspace'] || {},
    };
  }

  @Post('queue/:queueName/pause')
  @ApiOperation({ summary: 'Pause a queue (stop processing new jobs)' })
  @ApiParam({ name: 'queueName', enum: ['notification', 'pricing-sync'] })
  async pauseQueue(@Param('queueName') queueName: string) {
    // Note: This would require additional methods in your queue services
    return {
      message: `Pause functionality for ${queueName} queue not yet implemented`,
      queueName,
      timestamp: new Date().toISOString(),
    };
  }

  @Post('queue/:queueName/resume')
  @ApiOperation({ summary: 'Resume a paused queue' })
  @ApiParam({ name: 'queueName', enum: ['notification', 'pricing-sync'] })
  async resumeQueue(@Param('queueName') queueName: string) {
    // Note: This would require additional methods in your queue services
    return {
      message: `Resume functionality for ${queueName} queue not yet implemented`,
      queueName,
      timestamp: new Date().toISOString(),
    };
  }

  @Delete('queue/:queueName/failed')
  @ApiOperation({ summary: 'Clear all failed jobs from a queue' })
  @ApiParam({ name: 'queueName', enum: ['notification', 'pricing-sync'] })
  async clearFailedJobs(@Param('queueName') queueName: string) {
    let queueService: any;

    switch (queueName.toLowerCase()) {
      case 'notification':
        queueService = this.notificationQueueService;
        break;
      case 'pricing-sync':
      case 'pricing':
        queueService = this.pricingSyncQueueService;
        break;
      default:
        throw new Error(`Unknown queue: ${queueName}`);
    }

    // Use existing cleanQueue method with 0 grace period for failed jobs
    await queueService.cleanQueue(0);

    return {
      message: `Failed jobs cleared from ${queueName} queue`,
      queueName,
      timestamp: new Date().toISOString(),
    };
  }

  @Delete('queue/:queueName/clear-all')
  @ApiOperation({
    summary:
      'Clear all jobs from a specific queue (DANGEROUS - use with caution)',
    description:
      'This will remove all jobs (waiting, active, completed, failed, delayed) from the specified queue. Use only for maintenance or testing.',
  })
  @ApiParam({ name: 'queueName', enum: ['notification', 'pricing-sync'] })
  @ApiResponse({
    status: 200,
    description: 'Queue cleared successfully',
    schema: {
      type: 'object',
      properties: {
        message: { type: 'string' },
        queueName: { type: 'string' },
        timestamp: { type: 'string' },
        jobsCleared: { type: 'number' },
      },
    },
  })
  async clearAllJobsFromQueue(@Param('queueName') queueName: string) {
    this.logger.warn(
      `CLEARING ALL JOBS FROM ${queueName.toUpperCase()} QUEUE - This is a destructive operation!`,
    );

    let queueService: any;
    let queueDisplayName: string;

    switch (queueName.toLowerCase()) {
      case 'notification':
        queueService = this.notificationQueueService;
        queueDisplayName = 'Notification Queue';
        break;
      case 'pricing-sync':
      case 'pricing':
        queueService = this.pricingSyncQueueService;
        queueDisplayName = 'Pricing Sync Queue';
        break;
      default:
        throw new Error(`Unknown queue: ${queueName}`);
    }

    try {
      // Clear all jobs (including delayed, waiting, active)
      const clearResult = await queueService.clearAllJobs();

      this.logger.log(
        `Cleared ${clearResult.total} jobs from ${queueDisplayName}`,
      );

      return {
        message: `Successfully cleared ${clearResult.total} jobs from ${queueDisplayName}`,
        queueName: queueName,
        queueDisplayName: queueDisplayName,
        jobsCleared: clearResult.total,
        breakdown: clearResult,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      this.logger.error(`Error clearing ${queueName} queue: ${error.message}`);
      return {
        message: `Error clearing ${queueDisplayName}: ${error.message}`,
        queueName: queueName,
        queueDisplayName: queueDisplayName,
        error: error.message,
        timestamp: new Date().toISOString(),
      };
    }
  }

  @Delete('job/:queueName/:jobId')
  @ApiOperation({ summary: 'Remove a specific job from a queue' })
  @ApiParam({ name: 'queueName', enum: ['notification', 'pricing-sync'] })
  @ApiParam({ name: 'jobId', type: String, description: 'Job ID to remove' })
  @ApiResponse({
    status: 200,
    description: 'Job removed successfully',
  })
  async removeJob(
    @Param('queueName') queueName: string,
    @Param('jobId') jobId: string,
  ) {
    let queueService: any;

    switch (queueName.toLowerCase()) {
      case 'notification':
        queueService = this.notificationQueueService;
        break;
      case 'pricing-sync':
      case 'pricing':
        queueService = this.pricingSyncQueueService;
        break;
      default:
        throw new Error(`Unknown queue: ${queueName}`);
    }

    try {
      const job = await queueService.getJobDetails(jobId);
      if (!job) {
        return {
          success: false,
          message: 'Job not found',
          queueName,
          jobId,
          timestamp: new Date().toISOString(),
        };
      }

      // Remove the job using Bull's remove method
      await job.remove();

      this.logger.log(`Removed job ${jobId} from ${queueName} queue`);

      return {
        success: true,
        message: `Job ${jobId} removed successfully from ${queueName} queue`,
        queueName,
        jobId,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      this.logger.error(
        `Error removing job ${jobId} from ${queueName}: ${error.message}`,
      );
      return {
        success: false,
        message: `Error removing job: ${error.message}`,
        queueName,
        jobId,
        error: error.message,
        timestamp: new Date().toISOString(),
      };
    }
  }

  @Delete('queues/clear-all')
  @ApiOperation({
    summary: 'Clear all jobs from all queues (DANGEROUS - use with caution)',
    description:
      'This will remove all jobs (waiting, active, completed, failed, delayed) from both notification and pricing-sync queues. Use only for maintenance or testing.',
  })
  @ApiResponse({
    status: 200,
    description: 'All queues cleared successfully',
    schema: {
      type: 'object',
      properties: {
        message: { type: 'string' },
        timestamp: { type: 'string' },
        results: {
          type: 'object',
          properties: {
            notification: { type: 'object' },
            pricingSync: { type: 'object' },
          },
        },
      },
    },
  })
  async clearAllQueues() {
    this.logger.warn('CLEARING ALL QUEUES - This is a destructive operation!');

    const results = {
      notification: { cleared: 0, errors: [] },
      pricingSync: { cleared: 0, errors: [] },
    };

    try {
      // Clear notification queue
      try {
        const notificationClearResult =
          await this.notificationQueueService.clearAllJobs();
        results.notification.cleared = notificationClearResult.total;

        this.logger.log(
          `Cleared ${notificationClearResult.total} jobs from notification queue`,
        );
      } catch (error) {
        results.notification.errors.push(error.message);
        this.logger.error(
          `Error clearing notification queue: ${error.message}`,
        );
      }

      // Clear pricing sync queue
      try {
        const pricingSyncClearResult =
          await this.pricingSyncQueueService.clearAllJobs();
        results.pricingSync.cleared = pricingSyncClearResult.total;

        this.logger.log(
          `Cleared ${pricingSyncClearResult.total} jobs from pricing-sync queue`,
        );
      } catch (error) {
        results.pricingSync.errors.push(error.message);
        this.logger.error(
          `Error clearing pricing-sync queue: ${error.message}`,
        );
      }

      const totalCleared =
        results.notification.cleared + results.pricingSync.cleared;
      const hasErrors =
        results.notification.errors.length > 0 ||
        results.pricingSync.errors.length > 0;

      return {
        message: hasErrors
          ? `Cleared ${totalCleared} jobs with some errors. Check results for details.`
          : `Successfully cleared ${totalCleared} jobs from all queues`,
        timestamp: new Date().toISOString(),
        results,
        summary: {
          totalJobsCleared: totalCleared,
          hasErrors,
          errorCount:
            results.notification.errors.length +
            results.pricingSync.errors.length,
        },
      };
    } catch (error) {
      this.logger.error(
        `Critical error during queue clearing: ${error.message}`,
      );
      return {
        message: 'Critical error occurred during queue clearing',
        timestamp: new Date().toISOString(),
        error: error.message,
        results,
      };
    }
  }

  @Get('health-check')
  @ApiOperation({
    summary: 'Comprehensive health check for all queue components',
  })
  @ApiResponse({ status: 200, description: 'Health check results' })
  async comprehensiveHealthCheck() {
    const startTime = Date.now();

    try {
      const [redisHealth, notificationStats, pricingSyncStats] =
        await Promise.all([
          this.redisService.ping(),
          this.notificationQueueService.getQueueStats(),
          this.pricingSyncQueueService.getQueueStats(),
        ]);

      const responseTime = Date.now() - startTime;
      const isHealthy =
        redisHealth &&
        this.getQueueHealth(notificationStats).status === 'healthy' &&
        this.getQueueHealth(pricingSyncStats).status === 'healthy';

      return {
        healthy: isHealthy,
        timestamp: new Date().toISOString(),
        responseTime: `${responseTime}ms`,
        components: {
          redis: {
            healthy: redisHealth,
            status: redisHealth ? 'connected' : 'disconnected',
          },
          queues: {
            notification: {
              healthy:
                this.getQueueHealth(notificationStats).status === 'healthy',
              ...this.getQueueHealth(notificationStats),
            },
            pricingSync: {
              healthy:
                this.getQueueHealth(pricingSyncStats).status === 'healthy',
              ...this.getQueueHealth(pricingSyncStats),
            },
          },
        },
        summary: {
          totalActiveJobs: notificationStats.active + pricingSyncStats.active,
          totalFailedJobs: notificationStats.failed + pricingSyncStats.failed,
          totalWaitingJobs:
            notificationStats.waiting + pricingSyncStats.waiting,
        },
      };
    } catch (error) {
      return {
        healthy: false,
        timestamp: new Date().toISOString(),
        responseTime: `${Date.now() - startTime}ms`,
        error: error.message,
      };
    }
  }

  private getQueueHealth(stats: any) {
    const totalJobs =
      stats.waiting +
      stats.active +
      stats.completed +
      stats.failed +
      stats.delayed;
    const failureRate = totalJobs > 0 ? (stats.failed / totalJobs) * 100 : 0;

    let status = 'healthy';
    const issues = [];

    if (failureRate > 10) {
      status = 'unhealthy';
      issues.push(`High failure rate: ${failureRate.toFixed(1)}%`);
    } else if (failureRate > 5) {
      status = 'warning';
      issues.push(`Moderate failure rate: ${failureRate.toFixed(1)}%`);
    }

    if (stats.waiting > 100) {
      status = status === 'healthy' ? 'warning' : status;
      issues.push(`High queue backlog: ${stats.waiting} waiting jobs`);
    }

    if (stats.active > 50) {
      status = status === 'healthy' ? 'warning' : status;
      issues.push(`High concurrent processing: ${stats.active} active jobs`);
    }

    return {
      status,
      failureRate: parseFloat(failureRate.toFixed(2)),
      issues,
      totalJobs,
    };
  }

  private getQueueRecommendations(stats: any) {
    const recommendations = [];
    const health = this.getQueueHealth(stats);

    if (health.failureRate > 10) {
      recommendations.push(
        'Investigate failed jobs and consider adjusting retry strategies',
      );
    }

    if (stats.waiting > 100) {
      recommendations.push(
        'Consider scaling up workers or optimizing job processing time',
      );
    }

    if (stats.active > 50) {
      recommendations.push(
        'Monitor system resources and consider worker concurrency limits',
      );
    }

    if (stats.delayed > 20) {
      recommendations.push('Review delayed job scheduling and timing');
    }

    if (recommendations.length === 0) {
      recommendations.push('Queue is operating normally');
    }

    return recommendations;
  }

  private parseRedisInfo(info: string) {
    const sections = {};
    let currentSection = '';

    info.split('\n').forEach((line) => {
      line = line.trim();
      if (line.startsWith('#')) {
        currentSection = line.substring(2);
        sections[currentSection] = {};
      } else if (line && line.includes(':')) {
        const [key, value] = line.split(':');
        if (currentSection && sections[currentSection]) {
          sections[currentSection][key] = value;
        }
      }
    });

    return sections;
  }
}
