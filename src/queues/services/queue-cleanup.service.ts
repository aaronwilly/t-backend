import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { QUEUE_NAMES } from '../../redis/redis.constants';
import { RedisService } from '../../redis/redis.service';

/**
 * Service to periodically clean up old BullMQ jobs to prevent Redis memory exhaustion.
 * Critical for systems with limited Redis memory (e.g., 256MB with allkeys-lru).
 */
@Injectable()
export class QueueCleanupService implements OnModuleInit {
  private readonly logger = new Logger(QueueCleanupService.name);
  private readonly MEMORY_WARNING_THRESHOLD = 0.8; // 80% memory usage

  constructor(
    @InjectQueue(QUEUE_NAMES.EMAIL) private emailQueue: Queue,
    @InjectQueue(QUEUE_NAMES.NOTIFICATION) private notificationQueue: Queue,
    @InjectQueue(QUEUE_NAMES.PRICING_SYNC) private pricingSyncQueue: Queue,
    @InjectQueue(QUEUE_NAMES.TASK_PROCESSING)
    private taskProcessingQueue: Queue,
    @InjectQueue(QUEUE_NAMES.DATA_SYNC) private dataSyncQueue: Queue,
    @InjectQueue(QUEUE_NAMES.AI_CLASSIFICATION)
    private aiClassificationQueue: Queue,
    private readonly redisService: RedisService,
  ) {}

  async onModuleInit() {
    this.logger.log('🧹 Queue Cleanup Service initialized');
    // Run initial cleanup on startup
    await this.cleanAllQueues();
  }

  /**
   * Clean all queues every hour
   */
  @Cron(CronExpression.EVERY_HOUR)
  async scheduledCleanup() {
    this.logger.log('🧹 Running scheduled queue cleanup...');
    await this.cleanAllQueues();
    await this.logRedisMemoryStatus();
  }

  /**
   * Check Redis memory every 5 minutes and warn if high
   */
  @Cron(CronExpression.EVERY_5_MINUTES)
  async checkRedisMemory() {
    const memoryInfo = await this.getRedisMemoryInfo();

    if (memoryInfo && memoryInfo.usagePercent > this.MEMORY_WARNING_THRESHOLD) {
      this.logger.warn(
        `⚠️  Redis memory usage HIGH: ${(memoryInfo.usagePercent * 100).toFixed(1)}% ` +
          `(${this.formatBytes(memoryInfo.usedMemory)} / ${this.formatBytes(memoryInfo.maxMemory)})`,
      );

      // Trigger emergency cleanup if memory is critically high (>90%)
      if (memoryInfo.usagePercent > 0.9) {
        this.logger.error(
          '🚨 Redis memory CRITICAL! Running emergency cleanup...',
        );
        await this.emergencyCleanup();
      }
    }
  }

  /**
   * Clean old jobs from all queues
   */
  async cleanAllQueues(): Promise<void> {
    const queues = [
      { name: 'email', queue: this.emailQueue },
      { name: 'notification', queue: this.notificationQueue },
      { name: 'pricing-sync', queue: this.pricingSyncQueue },
      { name: 'task-processing', queue: this.taskProcessingQueue },
      { name: 'data-sync', queue: this.dataSyncQueue },
      { name: 'ai-classification', queue: this.aiClassificationQueue },
    ];

    const oneHourAgo = 60 * 60 * 1000; // 1 hour in ms
    const oneDayAgo = 24 * 60 * 60 * 1000; // 24 hours in ms

    for (const { name, queue } of queues) {
      try {
        // Clean completed jobs older than 1 hour
        const completedCleaned = await queue.clean(
          oneHourAgo,
          1000,
          'completed',
        );

        // Clean failed jobs older than 24 hours
        const failedCleaned = await queue.clean(oneDayAgo, 100, 'failed');

        if (completedCleaned.length > 0 || failedCleaned.length > 0) {
          this.logger.log(
            `🗑️  ${name}: cleaned ${completedCleaned.length} completed, ${failedCleaned.length} failed jobs`,
          );
        }
      } catch (error) {
        this.logger.error(`Error cleaning ${name} queue: ${error.message}`);
      }
    }
  }

  /**
   * Emergency cleanup when Redis memory is critically high
   * More aggressive - cleans all completed jobs and old failed jobs
   */
  async emergencyCleanup(): Promise<void> {
    this.logger.warn('🚨 Starting emergency queue cleanup...');

    const queues = [
      { name: 'email', queue: this.emailQueue },
      { name: 'notification', queue: this.notificationQueue },
      { name: 'pricing-sync', queue: this.pricingSyncQueue },
      { name: 'task-processing', queue: this.taskProcessingQueue },
      { name: 'data-sync', queue: this.dataSyncQueue },
      { name: 'ai-classification', queue: this.aiClassificationQueue },
    ];

    let totalCleaned = 0;

    for (const { name, queue } of queues) {
      try {
        // Clean ALL completed jobs (grace period = 0)
        const completedCleaned = await queue.clean(0, 10000, 'completed');

        // Clean failed jobs older than 1 hour
        const failedCleaned = await queue.clean(60 * 60 * 1000, 1000, 'failed');

        const cleaned = completedCleaned.length + failedCleaned.length;
        totalCleaned += cleaned;

        if (cleaned > 0) {
          this.logger.warn(
            `🗑️  ${name}: emergency cleaned ${completedCleaned.length} completed, ${failedCleaned.length} failed`,
          );
        }
      } catch (error) {
        this.logger.error(
          `Error during emergency cleanup of ${name}: ${error.message}`,
        );
      }
    }

    this.logger.warn(
      `🚨 Emergency cleanup complete: ${totalCleaned} jobs removed`,
    );
  }

  /**
   * Get Redis memory information
   */
  async getRedisMemoryInfo(): Promise<{
    usedMemory: number;
    maxMemory: number;
    usagePercent: number;
  } | null> {
    try {
      const info = await this.redisService.info();
      if (!info) return null;

      // Parse memory info from Redis INFO command
      const usedMemoryMatch = info.match(/used_memory:(\d+)/);
      const maxMemoryMatch = info.match(/maxmemory:(\d+)/);

      if (!usedMemoryMatch) return null;

      const usedMemory = parseInt(usedMemoryMatch[1], 10);
      const maxMemory = maxMemoryMatch ? parseInt(maxMemoryMatch[1], 10) : 0;

      // If maxmemory is 0, it means no limit (use 256MB as assumed limit)
      const effectiveMax = maxMemory > 0 ? maxMemory : 256 * 1024 * 1024;

      return {
        usedMemory,
        maxMemory: effectiveMax,
        usagePercent: usedMemory / effectiveMax,
      };
    } catch (error) {
      this.logger.error(`Error getting Redis memory info: ${error.message}`);
      return null;
    }
  }

  /**
   * Log current Redis memory status
   */
  async logRedisMemoryStatus(): Promise<void> {
    const memoryInfo = await this.getRedisMemoryInfo();

    if (memoryInfo) {
      const usagePercent = (memoryInfo.usagePercent * 100).toFixed(1);
      const used = this.formatBytes(memoryInfo.usedMemory);
      const max = this.formatBytes(memoryInfo.maxMemory);

      this.logger.log(`📊 Redis Memory: ${used} / ${max} (${usagePercent}%)`);
    }
  }

  /**
   * Get queue statistics for all queues
   */
  async getAllQueueStats(): Promise<Record<string, any>> {
    const queues = [
      { name: 'email', queue: this.emailQueue },
      { name: 'notification', queue: this.notificationQueue },
      { name: 'pricing-sync', queue: this.pricingSyncQueue },
      { name: 'task-processing', queue: this.taskProcessingQueue },
      { name: 'data-sync', queue: this.dataSyncQueue },
      { name: 'ai-classification', queue: this.aiClassificationQueue },
    ];

    const stats: Record<string, any> = {};

    for (const { name, queue } of queues) {
      try {
        const [waiting, active, completed, failed, delayed] = await Promise.all(
          [
            queue.getWaitingCount(),
            queue.getActiveCount(),
            queue.getCompletedCount(),
            queue.getFailedCount(),
            queue.getDelayedCount(),
          ],
        );

        stats[name] = { waiting, active, completed, failed, delayed };
      } catch (error) {
        stats[name] = { error: error.message };
      }
    }

    return stats;
  }

  private formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }
}
