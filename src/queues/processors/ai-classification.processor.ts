import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { Job } from 'bullmq';
import { QUEUE_NAMES } from '../../redis/redis.constants';
import { AiClassificationJobData } from '../services/ai-classification-queue.service';

@Processor(QUEUE_NAMES.AI_CLASSIFICATION)
export class AiClassificationProcessor extends WorkerHost {
  private readonly logger = new Logger(AiClassificationProcessor.name);
  private zendeskCommentsUpdateService: any;

  constructor(private moduleRef: ModuleRef) {
    super();
  }

  @OnWorkerEvent('active')
  onActive(job: Job) {
    this.logger.log(`Job ${job.id} is now active`);
  }

  async process(job: Job<AiClassificationJobData, any, string>): Promise<any> {
    const { ticketId, timestamp } = job.data;

    this.logger.log(
      `Processing AI classification job ${job.id} for ticket: ${ticketId}`,
    );
    this.logger.log(
      `Job was originally scheduled at: ${timestamp}, processing now after 5-minute delay`,
    );

    try {
      await job.updateProgress(10);

      // Lazily resolve the service to avoid circular dependency issues
      if (!this.zendeskCommentsUpdateService) {
        try {
          this.zendeskCommentsUpdateService = this.moduleRef.get(
            'ZendeskCommentsUpdateService',
            { strict: false },
          );
        } catch (error) {
          this.logger.error(
            'Failed to resolve ZendeskCommentsUpdateService',
            error.message,
          );
          throw new Error('ZendeskCommentsUpdateService not available');
        }
      }

      await job.updateProgress(25);

      // Call updateComments with forceAiClassification flag set to true
      this.logger.log(
        `Calling updateComments for ticket ${ticketId} with AI classification enabled`,
      );

      const result = await this.zendeskCommentsUpdateService.updateComments(
        ticketId,
        true, // forceAiClassification parameter
      );

      await job.updateProgress(100);

      this.logger.log(
        `AI classification completed successfully for ticket: ${ticketId}`,
      );

      return {
        success: true,
        ticketId,
        timestamp: new Date().toISOString(),
        result,
      };
    } catch (error) {
      this.logger.error(
        `Failed to process AI classification for ticket ${ticketId}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }
}
