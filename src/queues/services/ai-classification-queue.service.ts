import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue, Job } from 'bullmq';
import { QUEUE_NAMES } from '../../redis/redis.constants';

export interface AiClassificationJobData {
  ticketId: number;
  timestamp: Date;
}

@Injectable()
export class AiClassificationQueueService {
  private readonly logger = new Logger(AiClassificationQueueService.name);

  constructor(
    @InjectQueue(QUEUE_NAMES.AI_CLASSIFICATION)
    private aiClassificationQueue: Queue<AiClassificationJobData>,
  ) {}

  /**
   * Add or update AI classification job for a ticket with 5-minute delay
   * If a job already exists for this ticket, it will be removed and a new one created
   */
  async scheduleClassification(
    ticketId: number,
  ): Promise<Job<AiClassificationJobData>> {
    this.logger.log(`Scheduling AI classification for ticket ${ticketId}`);

    // Cancel any existing job for this ticket
    await this.cancelClassificationForTicket(ticketId);

    // Add new job with 5-minute delay
    const jobData: AiClassificationJobData = {
      ticketId,
      timestamp: new Date(),
    };

    const fiveMinutesInMs = 5 * 60 * 1000; // 5 minutes

    return this.aiClassificationQueue.add('classify-ticket', jobData, {
      jobId: `ticket-${ticketId}`, // Use ticket ID as job ID to prevent duplicates
      delay: fiveMinutesInMs,
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      // ⚡ Aggressive cleanup for limited Redis memory
      removeOnComplete: { age: 18000, count: 10 },
      removeOnFail: { age: 86400, count: 5 },
    });
  }

  /**
   * Cancel AI classification job for a specific ticket
   */
  async cancelClassificationForTicket(ticketId: number): Promise<boolean> {
    try {
      const jobId = `ticket-${ticketId}`;
      const job = await this.aiClassificationQueue.getJob(jobId);

      if (job) {
        const state = await job.getState();
        // Only remove if job is still waiting/delayed (not already processing or completed)
        if (state === 'delayed' || state === 'waiting') {
          await job.remove();
          this.logger.log(
            `Cancelled existing AI classification job for ticket ${ticketId}`,
          );
          return true;
        }
      }
      return false;
    } catch (error) {
      this.logger.error(
        `Error cancelling AI classification job for ticket ${ticketId}: ${error.message}`,
      );
      return false;
    }
  }

  /**
   * Get queue statistics
   */
  async getQueueStats() {
    const waiting = await this.aiClassificationQueue.getWaiting();
    const active = await this.aiClassificationQueue.getActive();
    const completed = await this.aiClassificationQueue.getCompleted();
    const failed = await this.aiClassificationQueue.getFailed();
    const delayed = await this.aiClassificationQueue.getDelayed();

    return {
      waiting: waiting.length,
      active: active.length,
      completed: completed.length,
      failed: failed.length,
      delayed: delayed.length,
    };
  }

  /**
   * Get job details by ticket ID
   */
  async getJobDetailsForTicket(ticketId: number): Promise<any> {
    try {
      const jobId = `ticket-${ticketId}`;
      const job = await this.aiClassificationQueue.getJob(jobId);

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
        `Error getting job details for ticket ${ticketId}: ${error.message}`,
      );
      return null;
    }
  }

  /**
   * Get all pending classification jobs
   */
  async getPendingJobs(): Promise<any[]> {
    try {
      const delayed = await this.aiClassificationQueue.getDelayed();
      const waiting = await this.aiClassificationQueue.getWaiting();

      const allJobs = [...delayed, ...waiting];

      return allJobs.map((job) => ({
        id: job.id,
        ticketId: job.data.ticketId,
        timestamp: job.data.timestamp,
        state: 'pending',
      }));
    } catch (error) {
      this.logger.error(`Error getting pending jobs: ${error.message}`);
      return [];
    }
  }

  /**
   * Clean old jobs (completed and failed only)
   */
  async cleanQueue(grace = 24 * 60 * 60 * 1000): Promise<void> {
    await this.aiClassificationQueue.clean(grace, 0, 'completed');
    await this.aiClassificationQueue.clean(grace, 0, 'failed');
    this.logger.log('AI classification queue cleaned');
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
    this.logger.warn('CLEARING ALL JOBS FROM AI CLASSIFICATION QUEUE');

    // Get counts before clearing
    const [waiting, active, completed, failed, delayed] = await Promise.all([
      this.aiClassificationQueue.getWaiting(),
      this.aiClassificationQueue.getActive(),
      this.aiClassificationQueue.getCompleted(),
      this.aiClassificationQueue.getFailed(),
      this.aiClassificationQueue.getDelayed(),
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
      this.aiClassificationQueue.clean(0, 0, 'completed'),
      // Remove failed jobs
      this.aiClassificationQueue.clean(0, 0, 'failed'),
      // Remove delayed jobs
      ...delayed.map((job) => job.remove()),
    ]);

    this.logger.log(
      `Cleared ${counts.total} jobs from AI classification queue: ${JSON.stringify(counts)}`,
    );
    return counts;
  }
}
