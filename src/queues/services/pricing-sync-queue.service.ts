import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue, Job } from 'bullmq';
import { QUEUE_NAMES } from '../../redis/redis.constants';

export interface PricingSyncJobData {
  listingId: string;
  propertyId?: string;
  externalListingId?: string;
  operation: 'sync' | 'update' | 'bulk_update' | 'los_create';
  data?: Record<string, any>;
  userEmail?: string;
  priority?: number;
  retryCount?: number;
  metadata?: {
    startDate?: string;
    endDate?: string;
    pmsType?: string;
    apiKeyId?: string;
    batchId?: string;
    multiUnitId?: string;
  };
}

@Injectable()
export class PricingSyncQueueService {
  private readonly logger = new Logger(PricingSyncQueueService.name);

  constructor(
    @InjectQueue(QUEUE_NAMES.PRICING_SYNC)
    private pricingSyncQueue: Queue<PricingSyncJobData>,
  ) {}

  /**
   * Check if a property can be queued (no duplicates, respects cooldown)
   */
  async canPropertyBeQueued(
    listingId: string,
    operation: string,
    cooldownMinutes = 30,
  ): Promise<{
    canQueue: boolean;
    reason?: string;
    existingJobId?: string;
    cooldownEndsAt?: Date;
  }> {
    try {
      // Check for active and waiting jobs
      const [activeJobs, waitingJobs, delayedJobs] = await Promise.all([
        this.pricingSyncQueue.getActive(),
        this.pricingSyncQueue.getWaiting(),
        this.pricingSyncQueue.getDelayed(),
      ]);

      const allPendingJobs = [...activeJobs, ...waitingJobs, ...delayedJobs];

      // Check if property is already in queue
      const existingJob = allPendingJobs.find(
        (job) =>
          job.data.listingId === listingId && job.data.operation === operation,
      );

      if (existingJob) {
        return {
          canQueue: false,
          reason: `Property ${listingId} already has a ${operation} job in queue`,
          existingJobId: existingJob.id?.toString(),
        };
      }

      // Check cooldown period for completed jobs
      const completedJobs = await this.pricingSyncQueue.getCompleted(0, 50); // Check last 50 completed jobs
      const cooldownMs = cooldownMinutes * 60 * 1000;
      const now = Date.now();

      const recentCompletedJob = completedJobs.find(
        (job) =>
          job.data.listingId === listingId &&
          job.data.operation === operation &&
          job.finishedOn &&
          now - job.finishedOn < cooldownMs,
      );

      if (recentCompletedJob) {
        const cooldownEndsAt = new Date(
          recentCompletedJob.finishedOn! + cooldownMs,
        );
        const remainingMinutes = Math.ceil(
          (cooldownEndsAt.getTime() - now) / (60 * 1000),
        );

        return {
          canQueue: false,
          reason: `Property ${listingId} is in cooldown period. Can queue again in ${remainingMinutes} minutes`,
          cooldownEndsAt,
        };
      }

      return { canQueue: true };
    } catch (error) {
      this.logger.error(
        `Error checking if property ${listingId} can be queued: ${error.message}`,
      );
      // If we can't check, allow queuing to avoid blocking operations
      return { canQueue: true };
    }
  }

  /**
   * Add a pricing sync job to the queue with duplicate prevention
   */
  async addPricingSyncJob(
    jobData: PricingSyncJobData,
    options?: {
      priority?: number;
      delay?: number;
      attempts?: number;
      forceDuplicate?: boolean; // Allow bypassing duplicate check
      cooldownMinutes?: number;
    },
  ): Promise<Job<PricingSyncJobData> | null> {
    this.logger.log(
      `Attempting to add pricing sync job for listing: ${jobData.listingId}, operation: ${jobData.operation}`,
    );

    // Check for duplicates unless forced
    if (!options?.forceDuplicate) {
      const duplicateCheck = await this.canPropertyBeQueued(
        jobData.listingId,
        jobData.operation,
        options?.cooldownMinutes,
      );

      if (!duplicateCheck.canQueue) {
        this.logger.warn(`Skipping duplicate job: ${duplicateCheck.reason}`);
        return null;
      }
    }

    this.logger.log(
      `Adding pricing sync job for listing: ${jobData.listingId}, operation: ${jobData.operation}`,
    );

    return this.pricingSyncQueue.add('pricing-sync', jobData, {
      priority: options?.priority || jobData.priority || 0,
      delay: options?.delay || 0,
      attempts: options?.attempts || 5, // More attempts for pricing sync
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: 30,
      removeOnFail: 15,
      jobId: `pricing-${jobData.listingId}-${jobData.operation}-${Date.now()}`, // Unique job ID
    });
  }

  /**
   * Sync pricing for a single listing
   */
  async syncListingPricing(
    listingId: string,
    userEmail: string,
    metadata?: PricingSyncJobData['metadata'],
    priority = 5,
  ): Promise<Job<PricingSyncJobData>> {
    return this.addPricingSyncJob({
      listingId,
      operation: 'sync',
      userEmail,
      metadata,
      priority,
    });
  }

  /**
   * Update pricing for a listing
   */
  async updateListingPricing(
    listingId: string,
    userEmail: string,
    data: Record<string, any>,
    metadata?: PricingSyncJobData['metadata'],
    priority = 3,
  ): Promise<Job<PricingSyncJobData>> {
    return this.addPricingSyncJob({
      listingId,
      operation: 'update',
      data,
      userEmail,
      metadata,
      priority,
    });
  }

  /**
   * Create LOS (Length of Stay) records
   */
  async createLosRecords(
    listingId: string,
    userEmail: string,
    data: Record<string, any>,
    metadata?: PricingSyncJobData['metadata'],
    priority = 8,
  ): Promise<Job<PricingSyncJobData>> {
    return this.addPricingSyncJob({
      listingId,
      operation: 'los_create',
      data,
      userEmail,
      metadata,
      priority,
    });
  }

  /**
   * Bulk update pricing for multiple listings with deduplication
   */
  async bulkUpdatePricing(
    listings: Array<{
      listingId: string;
      propertyId?: string;
      externalListingId?: string;
      data?: Record<string, any>;
    }>,
    userEmail: string,
    batchId: string,
    metadata?: Omit<PricingSyncJobData['metadata'], 'batchId'>,
    priority = 2,
    options?: {
      forceDuplicate?: boolean;
      cooldownMinutes?: number;
    },
  ): Promise<{
    queued: Job<PricingSyncJobData>[];
    skipped: Array<{
      listingId: string;
      reason: string;
      existingJobId?: string;
      cooldownEndsAt?: Date;
    }>;
  }> {
    this.logger.log(
      `Adding bulk pricing sync for ${listings.length} listings, batch: ${batchId}`,
    );

    const queuedJobs: Job<PricingSyncJobData>[] = [];
    const skippedJobs: Array<{
      listingId: string;
      reason: string;
      existingJobId?: string;
      cooldownEndsAt?: Date;
    }> = [];

    // Process each listing
    for (let index = 0; index < listings.length; index++) {
      const listing = listings[index];

      try {
        const job = await this.addPricingSyncJob(
          {
            listingId: listing.listingId,
            propertyId: listing.propertyId,
            externalListingId: listing.externalListingId,
            operation: 'bulk_update',
            data: listing.data,
            userEmail,
            metadata: {
              ...metadata,
              batchId,
            },
            priority,
          },
          {
            delay: index * 1000, // Stagger by 1 second to avoid overwhelming the PMS
            forceDuplicate: options?.forceDuplicate,
            cooldownMinutes: options?.cooldownMinutes,
          },
        );

        if (job) {
          queuedJobs.push(job);
        } else {
          // Job was skipped due to duplicate/cooldown
          const duplicateCheck = await this.canPropertyBeQueued(
            listing.listingId,
            'bulk_update',
            options?.cooldownMinutes,
          );

          skippedJobs.push({
            listingId: listing.listingId,
            reason: duplicateCheck.reason || 'Job was skipped',
            existingJobId: duplicateCheck.existingJobId,
            cooldownEndsAt: duplicateCheck.cooldownEndsAt,
          });
        }
      } catch (error) {
        this.logger.error(
          `Error adding bulk pricing job for listing ${listing.listingId}: ${error.message}`,
        );
        skippedJobs.push({
          listingId: listing.listingId,
          reason: `Error: ${error.message}`,
        });
      }
    }

    this.logger.log(
      `Bulk pricing sync completed: ${queuedJobs.length} queued, ${skippedJobs.length} skipped`,
    );

    return {
      queued: queuedJobs,
      skipped: skippedJobs,
    };
  }

  /**
   * Check if a listing is currently being processed
   */
  async isListingBeingProcessed(listingId: string): Promise<boolean> {
    const activeJobs = await this.pricingSyncQueue.getActive();
    const waitingJobs = await this.pricingSyncQueue.getWaiting();

    const allJobs = [...activeJobs, ...waitingJobs];
    return allJobs.some((job) => job.data.listingId === listingId);
  }

  /**
   * Get processing status for a listing
   */
  async getListingProcessingStatus(listingId: string): Promise<{
    isProcessing: boolean;
    activeJobs: number;
    waitingJobs: number;
    jobs: Array<{ id: string; operation: string; progress: number }>;
  }> {
    const activeJobs = await this.pricingSyncQueue.getActive();
    const waitingJobs = await this.pricingSyncQueue.getWaiting();

    const listingActiveJobs = activeJobs.filter(
      (job) => job.data.listingId === listingId,
    );
    const listingWaitingJobs = waitingJobs.filter(
      (job) => job.data.listingId === listingId,
    );

    const jobs = [...listingActiveJobs, ...listingWaitingJobs].map((job) => ({
      id: job.id.toString(),
      operation: job.data.operation,
      progress: typeof job.progress === 'number' ? job.progress : 0,
    }));

    return {
      isProcessing:
        listingActiveJobs.length > 0 || listingWaitingJobs.length > 0,
      activeJobs: listingActiveJobs.length,
      waitingJobs: listingWaitingJobs.length,
      jobs,
    };
  }

  /**
   * Get queue statistics
   */
  async getQueueStats() {
    const waiting = await this.pricingSyncQueue.getWaiting();
    const active = await this.pricingSyncQueue.getActive();
    const completed = await this.pricingSyncQueue.getCompleted();
    const failed = await this.pricingSyncQueue.getFailed();
    const delayed = await this.pricingSyncQueue.getDelayed();

    return {
      waiting: waiting.length,
      active: active.length,
      completed: completed.length,
      failed: failed.length,
      delayed: delayed.length,
    };
  }

  /**
   * Cancel all jobs for a specific listing
   */
  async cancelListingJobs(listingId: string): Promise<number> {
    const waitingJobs = await this.pricingSyncQueue.getWaiting();
    const delayedJobs = await this.pricingSyncQueue.getDelayed();

    const jobsToCancel = [...waitingJobs, ...delayedJobs].filter(
      (job) => job.data.listingId === listingId,
    );

    let cancelledCount = 0;
    for (const job of jobsToCancel) {
      try {
        await job.remove();
        cancelledCount++;
      } catch (error) {
        this.logger.error(`Error cancelling job ${job.id}: ${error.message}`);
      }
    }

    this.logger.log(
      `Cancelled ${cancelledCount} jobs for listing ${listingId}`,
    );
    return cancelledCount;
  }

  /**
   * Get detailed job information by ID
   */
  async getJobDetails(jobId: string): Promise<any> {
    try {
      const job = await this.pricingSyncQueue.getJob(jobId);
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
      let jobs: Job<PricingSyncJobData>[] = [];

      switch (status) {
        case 'waiting':
          jobs = await this.pricingSyncQueue.getWaiting(0, limit - 1);
          break;
        case 'active':
          jobs = await this.pricingSyncQueue.getActive(0, limit - 1);
          break;
        case 'completed':
          jobs = await this.pricingSyncQueue.getCompleted(0, limit - 1);
          break;
        case 'failed':
          jobs = await this.pricingSyncQueue.getFailed(0, limit - 1);
          break;
        case 'delayed':
          jobs = await this.pricingSyncQueue.getDelayed(0, limit - 1);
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
    listingId?: string;
    operation?: string;
    userEmail?: string;
    status?: string;
    limit?: number;
  }): Promise<any[]> {
    try {
      const {
        listingId,
        operation,
        userEmail,
        status = 'all',
        limit = 20,
      } = criteria;
      let allJobs: Job<PricingSyncJobData>[] = [];

      // Get jobs from all statuses if not specified
      if (status === 'all') {
        const [waiting, active, completed, failed, delayed] = await Promise.all(
          [
            this.pricingSyncQueue.getWaiting(0, limit - 1),
            this.pricingSyncQueue.getActive(0, limit - 1),
            this.pricingSyncQueue.getCompleted(0, limit - 1),
            this.pricingSyncQueue.getFailed(0, limit - 1),
            this.pricingSyncQueue.getDelayed(0, limit - 1),
          ],
        );
        allJobs = [...waiting, ...active, ...completed, ...failed, ...delayed];
      } else {
        allJobs = await this.getJobsByStatus(status, limit);
      }

      // Filter by criteria
      let filteredJobs = allJobs;

      if (listingId) {
        filteredJobs = filteredJobs.filter(
          (job) => job.data.listingId === listingId,
        );
      }

      if (operation) {
        filteredJobs = filteredJobs.filter(
          (job) => job.data.operation === operation,
        );
      }

      if (userEmail) {
        filteredJobs = filteredJobs.filter(
          (job) => job.data.userEmail === userEmail,
        );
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
    await this.pricingSyncQueue.clean(grace, 0, 'completed');
    await this.pricingSyncQueue.clean(grace, 0, 'failed');
    this.logger.log('Pricing sync queue cleaned');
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
    this.logger.warn('CLEARING ALL JOBS FROM PRICING SYNC QUEUE');

    // Get counts before clearing
    const [waiting, active, completed, failed, delayed] = await Promise.all([
      this.pricingSyncQueue.getWaiting(),
      this.pricingSyncQueue.getActive(),
      this.pricingSyncQueue.getCompleted(),
      this.pricingSyncQueue.getFailed(),
      this.pricingSyncQueue.getDelayed(),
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
      this.pricingSyncQueue.clean(0, 0, 'completed'),
      // Remove failed jobs
      this.pricingSyncQueue.clean(0, 0, 'failed'),
      // Remove delayed jobs
      ...delayed.map((job) => job.remove()),
    ]);

    this.logger.log(
      `Cleared ${counts.total} jobs from pricing sync queue: ${JSON.stringify(counts)}`,
    );
    return counts;
  }
}
