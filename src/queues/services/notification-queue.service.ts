import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue, Job } from 'bullmq';
import { QUEUE_NAMES } from '../../redis/redis.constants';

export interface NotificationJobData {
  userId: string;
  type: 'slack' | 'email' | 'sms' | 'push' | 'webhook';
  title: string;
  message: string;
  data?: Record<string, any>;
  channels?: string[]; // For Slack channels
  webhookUrl?: string;
  priority?: number;
  scheduledFor?: Date;
}

@Injectable()
export class NotificationQueueService {
  private readonly logger = new Logger(NotificationQueueService.name);

  constructor(
    @InjectQueue(QUEUE_NAMES.NOTIFICATION)
    private notificationQueue: Queue<NotificationJobData>,
  ) {}

  /**
   * Add a notification job to the queue
   */
  async sendNotification(
    notificationData: NotificationJobData,
    options?: {
      priority?: number;
      delay?: number;
      attempts?: number;
    },
  ): Promise<Job<NotificationJobData>> {
    this.logger.log(
      `Adding ${notificationData.type} notification job for user: ${notificationData.userId}`,
    );

    const delay = notificationData.scheduledFor
      ? notificationData.scheduledFor.getTime() - Date.now()
      : options?.delay || 0;

    return this.notificationQueue.add('send-notification', notificationData, {
      priority: options?.priority || notificationData.priority || 0,
      delay: Math.max(0, delay),
      attempts: options?.attempts || 3,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: 20,
      removeOnFail: 10,
    });
  }

  /**
   * Send a Slack notification
   */
  async sendSlackNotification(
    userId: string,
    title: string,
    message: string,
    channels: string[] = ['general'],
    priority = 0,
  ): Promise<Job<NotificationJobData>> {
    return this.sendNotification({
      userId,
      type: 'slack',
      title,
      message,
      channels,
      priority,
    });
  }

  /**
   * Send a webhook notification
   */
  async sendWebhookNotification(
    userId: string,
    webhookUrl: string,
    title: string,
    message: string,
    data?: Record<string, any>,
    priority = 0,
  ): Promise<Job<NotificationJobData>> {
    return this.sendNotification({
      userId,
      type: 'webhook',
      title,
      message,
      webhookUrl,
      data,
      priority,
    });
  }

  /**
   * Send a push notification
   */
  async sendPushNotification(
    userId: string,
    title: string,
    message: string,
    data?: Record<string, any>,
    priority = 0,
  ): Promise<Job<NotificationJobData>> {
    return this.sendNotification({
      userId,
      type: 'push',
      title,
      message,
      data,
      priority,
    });
  }

  /**
   * Schedule a notification for later
   */
  async scheduleNotification(
    notificationData: NotificationJobData,
    scheduledFor: Date,
  ): Promise<Job<NotificationJobData>> {
    return this.sendNotification({
      ...notificationData,
      scheduledFor,
    });
  }

  /**
   * Send bulk notifications
   */
  async sendBulkNotifications(
    notifications: NotificationJobData[],
  ): Promise<Job<NotificationJobData>[]> {
    this.logger.log(
      `Adding ${notifications.length} notification jobs to queue`,
    );

    const jobs = notifications.map((notification, index) =>
      this.notificationQueue.add('send-notification', notification, {
        delay: index * 50, // Stagger by 50ms
        removeOnComplete: 10,
        removeOnFail: 5,
      }),
    );

    return Promise.all(jobs);
  }

  /**
   * Get queue statistics
   */
  async getQueueStats() {
    const waiting = await this.notificationQueue.getWaiting();
    const active = await this.notificationQueue.getActive();
    const completed = await this.notificationQueue.getCompleted();
    const failed = await this.notificationQueue.getFailed();
    const delayed = await this.notificationQueue.getDelayed();

    return {
      waiting: waiting.length,
      active: active.length,
      completed: completed.length,
      failed: failed.length,
      delayed: delayed.length,
    };
  }

  /**
   * Cancel a scheduled notification
   */
  async cancelNotification(jobId: string): Promise<boolean> {
    try {
      const job = await this.notificationQueue.getJob(jobId);
      if (job) {
        await job.remove();
        this.logger.log(`Notification job ${jobId} cancelled`);
        return true;
      }
      return false;
    } catch (error) {
      this.logger.error(
        `Error cancelling notification job ${jobId}: ${error.message}`,
      );
      return false;
    }
  }

  /**
   * Get detailed job information by ID
   */
  async getJobDetails(jobId: string): Promise<any> {
    try {
      const job = await this.notificationQueue.getJob(jobId);
      if (!job) {
        return null;
      }

      return {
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
        opts: job.opts,
        state: await job.getState(),
      };
    } catch (error) {
      this.logger.error(
        `Error getting job details for ${jobId}: ${error.message}`,
      );
      return null;
    }
  }

  /**
   * Get jobs by status with detailed information
   */
  async getJobsByStatus(status: string, limit = 10): Promise<any[]> {
    try {
      let jobs: Job<NotificationJobData>[] = [];

      switch (status) {
        case 'waiting':
          jobs = await this.notificationQueue.getWaiting(0, limit - 1);
          break;
        case 'active':
          jobs = await this.notificationQueue.getActive(0, limit - 1);
          break;
        case 'completed':
          jobs = await this.notificationQueue.getCompleted(0, limit - 1);
          break;
        case 'failed':
          jobs = await this.notificationQueue.getFailed(0, limit - 1);
          break;
        case 'delayed':
          jobs = await this.notificationQueue.getDelayed(0, limit - 1);
          break;
        default:
          throw new Error(`Invalid status: ${status}`);
      }

      return jobs.map((job) => ({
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
        opts: job.opts,
        state: status,
      }));
    } catch (error) {
      this.logger.error(
        `Error getting jobs by status ${status}: ${error.message}`,
      );
      return [];
    }
  }

  /**
   * Search jobs by data criteria
   */
  async searchJobs(criteria: {
    userId?: string;
    type?: string;
    status?: string;
    limit?: number;
  }): Promise<any[]> {
    try {
      const { userId, type, status = 'all', limit = 20 } = criteria;
      let allJobs: Job<NotificationJobData>[] = [];

      // Get jobs from all statuses if not specified
      if (status === 'all') {
        const [waiting, active, completed, failed, delayed] = await Promise.all(
          [
            this.notificationQueue.getWaiting(0, limit - 1),
            this.notificationQueue.getActive(0, limit - 1),
            this.notificationQueue.getCompleted(0, limit - 1),
            this.notificationQueue.getFailed(0, limit - 1),
            this.notificationQueue.getDelayed(0, limit - 1),
          ],
        );
        allJobs = [...waiting, ...active, ...completed, ...failed, ...delayed];
      } else {
        allJobs = await this.getJobsByStatus(status, limit);
      }

      // Filter by criteria
      let filteredJobs = allJobs;

      if (userId) {
        filteredJobs = filteredJobs.filter((job) => job.data.userId === userId);
      }

      if (type) {
        filteredJobs = filteredJobs.filter((job) => job.data.type === type);
      }

      // Limit results
      filteredJobs = filteredJobs.slice(0, limit);

      return filteredJobs.map((job) => ({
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
        opts: job.opts,
        state: status === 'all' ? 'unknown' : status,
      }));
    } catch (error) {
      this.logger.error(`Error searching jobs: ${error.message}`);
      return [];
    }
  }

  /**
   * Clean old jobs (completed and failed only)
   */
  async cleanQueue(grace = 24 * 60 * 60 * 1000): Promise<void> {
    await this.notificationQueue.clean(grace, 0, 'completed');
    await this.notificationQueue.clean(grace, 0, 'failed');
    this.logger.log('Notification queue cleaned');
  }

  /**
   * Clear ALL jobs from queue (waiting, active, completed, failed, delayed)
   */
  async clearAllJobs(): Promise<{
    waiting: number;
    active: number;
    completed: number;
    failed: number;
    delayed: number;
    total: number;
  }> {
    this.logger.warn('CLEARING ALL JOBS FROM NOTIFICATION QUEUE');

    // Get counts before clearing
    const [waiting, active, completed, failed, delayed] = await Promise.all([
      this.notificationQueue.getWaiting(),
      this.notificationQueue.getActive(),
      this.notificationQueue.getCompleted(),
      this.notificationQueue.getFailed(),
      this.notificationQueue.getDelayed(),
    ]);

    const counts = {
      waiting: waiting.length,
      active: active.length,
      completed: completed.length,
      failed: failed.length,
      delayed: delayed.length,
      total:
        waiting.length +
        active.length +
        completed.length +
        failed.length +
        delayed.length,
    };

    // Remove all job types
    await Promise.all([
      // Remove waiting jobs
      ...waiting.map((job) => job.remove()),
      // Remove active jobs (these will be terminated)
      ...active.map((job) => job.remove()),
      // Remove completed jobs
      this.notificationQueue.clean(0, 0, 'completed'),
      // Remove failed jobs
      this.notificationQueue.clean(0, 0, 'failed'),
      // Remove delayed jobs
      ...delayed.map((job) => job.remove()),
    ]);

    this.logger.log(
      `Cleared ${counts.total} jobs from notification queue: ${JSON.stringify(counts)}`,
    );
    return counts;
  }
}
