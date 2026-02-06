import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, Inject, forwardRef } from '@nestjs/common';
import { Job } from 'bullmq';
import { QUEUE_NAMES } from '../../redis/redis.constants';
import { PricingSyncJobData } from '../services/pricing-sync-queue.service';
import { MarketService } from '../../market/market.service';

@Processor(QUEUE_NAMES.PRICING_SYNC)
export class PricingSyncProcessor extends WorkerHost {
  private readonly logger = new Logger(PricingSyncProcessor.name);

  constructor(
    @Inject(forwardRef(() => MarketService))
    private marketService: MarketService,
  ) {
    super();
  }

  async process(job: Job<PricingSyncJobData, any, string>): Promise<any> {
    const { listingId, operation, data, userEmail, metadata } = job.data;

    this.logger.log(
      `Processing pricing sync job ${job.id}: ${operation} for listing ${listingId}`,
    );

    try {
      await job.updateProgress(5);

      // Validate required data
      if (!listingId) {
        throw new Error('Listing ID is required');
      }

      await job.updateProgress(10);

      switch (operation) {
        case 'sync':
          await this.handlePricingTrigger(
            listingId,
            data,
            userEmail,
            metadata,
            job,
          );
          break;
        case 'update':
          await this.updateListingPricing(
            listingId,
            data,
            userEmail,
            metadata,
            job,
          );
          break;
        case 'bulk_update':
          await this.bulkUpdatePricing(
            listingId,
            data,
            userEmail,
            metadata,
            job,
          );
          break;
        case 'los_create':
          await this.createLosRecords(
            listingId,
            data,
            userEmail,
            metadata,
            job,
          );
          break;
        default:
          throw new Error(`Unsupported pricing sync operation: ${operation}`);
      }

      await job.updateProgress(100);

      this.logger.log(
        `Pricing sync completed successfully for listing: ${listingId}`,
      );

      return {
        success: true,
        operation,
        listingId,
        timestamp: new Date().toISOString(),
        metadata,
      };
    } catch (error) {
      this.logger.error(
        `Pricing sync failed for listing ${listingId}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Handle pricing trigger - calls the marketService.triggerPricing with single listing
   */
  private async handlePricingTrigger(
    listingId: string,
    data: Record<string, any>,
    userEmail: string,
    metadata?: PricingSyncJobData['metadata'],
    job?: Job<PricingSyncJobData>,
  ): Promise<void> {
    this.logger.log(`Triggering pricing for listing: ${listingId}`);

    try {
      if (job) await job.updateProgress(20);

      // Call the market service with single listing ID
      await this.marketService.triggerPricing({
        daily: data?.daily || true,
        propertyIds: [listingId], // Single listing ID in array
        push_to_pms: data?.push_to_pms || true,
        stays: data?.stays || true,
        trigger_summary: data?.trigger_summary || true,
      });

      if (job) await job.updateProgress(80);

      this.logger.log(
        `Successfully triggered pricing for listing: ${listingId}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to trigger pricing for listing ${listingId}: ${error.message}`,
      );
      throw error;
    }
  }

  /**
   * Update pricing for a listing
   */
  private async updateListingPricing(
    listingId: string,
    data: Record<string, any>,
    userEmail: string,
    metadata?: PricingSyncJobData['metadata'],
    job?: Job<PricingSyncJobData>,
  ): Promise<void> {
    this.logger.log(`Updating pricing for listing: ${listingId}`);

    if (job) await job.updateProgress(30);

    // Implement your pricing update logic here
    // This could involve API calls to PMS systems, database updates, etc.

    if (job) await job.updateProgress(90);

    // Simulate processing time
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }

  /**
   * Bulk update pricing for a listing
   */
  private async bulkUpdatePricing(
    listingId: string,
    data: Record<string, any>,
    userEmail: string,
    metadata?: PricingSyncJobData['metadata'],
    job?: Job<PricingSyncJobData>,
  ): Promise<void> {
    this.logger.log(
      `Bulk updating pricing for listing: ${listingId} (batch: ${metadata?.batchId})`,
    );

    if (job) await job.updateProgress(25);

    // Implement your bulk pricing update logic here

    if (job) await job.updateProgress(85);

    // Simulate processing time
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }

  /**
   * Create LOS records for a listing
   */
  private async createLosRecords(
    listingId: string,
    data: Record<string, any>,
    userEmail: string,
    metadata?: PricingSyncJobData['metadata'],
    job?: Job<PricingSyncJobData>,
  ): Promise<void> {
    this.logger.log(`Creating LOS records for listing: ${listingId}`);

    if (job) await job.updateProgress(20);

    // Implement your LOS creation logic here

    if (job) await job.updateProgress(95);

    // Simulate processing time
    await new Promise((resolve) => setTimeout(resolve, 4000));
  }
}
