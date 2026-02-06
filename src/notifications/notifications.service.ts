import {
  forwardRef,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { keys } from 'src/configs/keys';
import { WebClient, WebAPICallResult } from '@slack/web-api';
import { MarketService } from 'src/market/market.service';
import { PricingSyncQueueService } from 'src/queues/services/pricing-sync-queue.service';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Listing } from 'src/pms/schemas/listing.schema';
// import { createHmac } from 'crypto';

@Injectable()
export class NotificationsService {
  private slackClient: WebClient;

  constructor(
    private httpService: HttpService,
    @Inject(forwardRef(() => MarketService))
    private marketService: MarketService,
    @Inject(forwardRef(() => PricingSyncQueueService))
    private pricingSyncQueueService: PricingSyncQueueService,
    @InjectModel(Listing.name, 'listings')
    private listingModel: Model<Listing>,
  ) {
    this.slackClient = new WebClient(keys.slackBotToken);
  }

  create() {
    return 'This action adds a new notification';
  }

  /**
   * Get the latest scheduled delay from existing pricing queue jobs
   * Returns the delay in milliseconds that should be added to new jobs
   */
  private async getLatestScheduledDelay(): Promise<number> {
    try {
      // Get delayed and waiting jobs from the queue
      const [delayedJobs, waitingJobs] = await Promise.all([
        this.pricingSyncQueueService.getJobsByStatus(
          'delayed',
          Number.MAX_SAFE_INTEGER,
        ),
        this.pricingSyncQueueService.getJobsByStatus(
          'waiting',
          Number.MAX_SAFE_INTEGER,
        ),
      ]);

      const allJobs = [...delayedJobs, ...waitingJobs];

      if (allJobs.length === 0) {
        return 0; // No jobs queued, start from 0
      }

      // Find the maximum delay among all jobs
      let maxDelay = 0;
      const now = Date.now();

      for (const job of allJobs) {
        if (job.opts?.delay) {
          // Calculate when this job will run (timestamp + delay)
          const jobScheduledTime = job.timestamp + job.opts.delay;
          const delayFromNow = jobScheduledTime - now;
          maxDelay = Math.max(maxDelay, delayFromNow);
        }
      }

      // Return the max delay + 30 minutes (so new jobs start after the latest one)
      return Math.max(0, maxDelay + 30 * 60 * 1000);
    } catch (error) {
      console.error('Error getting latest scheduled delay:', error);
      return 0; // If error, start from 0
    }
  }

  /**
   * Get all listing IDs associated with a multi-unit ID
   * Returns the multi-unit itself and all its child listings
   */
  private async getListingIdsFromMultiUnit(
    multiUnitId: string,
  ): Promise<string[]> {
    try {
      const listingIds: string[] = [];

      // Find all listings that belong to this multi-unit
      // This includes both the parent (MTL) and children (MTL_CHILD)
      const listings = await this.listingModel
        .find({
          $or: [
            { externalListingId: multiUnitId },
            { parentListingId: multiUnitId },
          ],
          active: true,
        })
        .select('externalListingId')
        .lean()
        .exec();

      for (const listing of listings) {
        if (listing.externalListingId) {
          listingIds.push(listing.externalListingId);
        }
      }

      console.log(
        `Found ${listingIds.length} listings for multi-unit ${multiUnitId}`,
      );

      return listingIds;
    } catch (error) {
      console.error(
        `Error getting listing IDs from multi-unit ${multiUnitId}:`,
        error,
      );
      throw new HttpException(
        `Failed to get listings for multi-unit ${multiUnitId}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * Queue pricing trigger jobs with 30-minute delays between each listing
   * Prevents duplicate listings from being queued
   */
  async queuePricingTriggerJobs(listingIds: string[]): Promise<void> {
    console.log(
      `Queuing pricing trigger jobs for ${listingIds.length} listings`,
    );

    // Check for already queued listings to prevent duplicates
    const alreadyQueuedListings =
      await this.getAlreadyQueuedListings(listingIds);
    const newListingsToQueue = listingIds.filter(
      (id) => !alreadyQueuedListings.includes(id),
    );

    if (newListingsToQueue.length === 0) {
      console.log(
        'All listings are already queued, skipping duplicate queue entries',
      );
      return;
    }

    console.log(
      `Queuing ${newListingsToQueue.length} new listings (${alreadyQueuedListings.length} already queued)`,
    );

    // Queue each listing with 30-minute delays
    const jobs = [];
    for (let i = 0; i < newListingsToQueue.length; i++) {
      const listingId = newListingsToQueue[i];
      const delay = i * 30 * 60 * 1000; // 30 minutes in milliseconds
      await this.postToSlack(
        `:hourglass: Price trigger queued for listing ${listingId} with ${delay / 60000} minute delay.`,
      );
      const job = await this.pricingSyncQueueService.addPricingSyncJob(
        {
          listingId,
          operation: 'sync',
          userEmail: 'system@hyatus.com', // System-triggered job
          data: {
            daily: true,
            push_to_pms: true,
            stays: true,
            trigger_summary: true,
          },
          priority: 7, // High priority for pricing triggers
          metadata: {
            pmsType: 'trigger_pricing',
            batchId: `pricing_trigger_${Date.now()}`,
          },
        },
        {
          delay,
          attempts: 3,
          priority: 7,
          forceDuplicate: false, // Respect duplicate prevention
          cooldownMinutes: 30, // 30-minute cooldown
        },
      );

      if (job) {
        jobs.push(job);
        console.log(
          `Queued pricing job for listing ${listingId} with ${delay / 60000} minute delay (Job ID: ${job.id})`,
        );
      } else {
        console.log(
          `Skipped pricing job for listing ${listingId} - already in queue or in cooldown period`,
        );
        await this.postToSlack(
          `:warning: Skipped pricing trigger for listing ${listingId} - duplicate or in cooldown period.`,
        );
      }
    }

    console.log(`Successfully queued ${jobs.length} pricing trigger jobs`);
  }

  /**
   * Queue pricing trigger job for a multi-unit
   * Schedules job starting after the latest queued job + 30 minutes
   */
  async queuePricingTriggerJobsForMultiUnit(multiUnitId: string): Promise<{
    success: boolean;
    message: string;
    multiUnitId: string;
    totalListings: number;
    queuedListings: number;
    skippedListings: number;
    startDelayMinutes: number;
  }> {
    console.log(`Queuing pricing trigger job for multi-unit: ${multiUnitId}`);

    // Check if multi-unit is already queued
    const isProcessing =
      await this.pricingSyncQueueService.isListingBeingProcessed(multiUnitId);

    if (isProcessing) {
      const message =
        'Multi-unit is already queued, skipping duplicate queue entry';
      console.log(message);
      await this.postToSlack(
        `:information_source: Multi-unit ${multiUnitId}: ${message}`,
      );
      return {
        success: true,
        message,
        multiUnitId,
        totalListings: 1,
        queuedListings: 0,
        skippedListings: 1,
        startDelayMinutes: 0,
      };
    }

    // Get the latest scheduled delay from existing jobs
    const baseDelay = await this.getLatestScheduledDelay();
    const startDelayMinutes = Math.round(baseDelay / 60000);

    console.log(
      `Starting queue with base delay of ${startDelayMinutes} minutes (after latest queued job)`,
    );

    await this.postToSlack(
      `:rocket: Starting pricing trigger for multi-unit ${multiUnitId}, starting in ${startDelayMinutes} minutes`,
    );

    await this.postToSlack(
      `:hourglass: Price trigger queued for multi-unit ${multiUnitId} with ${startDelayMinutes} minute delay.`,
    );

    const job = await this.pricingSyncQueueService.addPricingSyncJob(
      {
        listingId: multiUnitId,
        operation: 'sync',
        userEmail: 'system@hyatus.com', // System-triggered job
        data: {
          daily: true,
          push_to_pms: true,
          stays: true,
          trigger_summary: true,
        },
        priority: 7, // High priority for pricing triggers
        metadata: {
          pmsType: 'trigger_pricing',
          batchId: `pricing_trigger_multiunit_${multiUnitId}_${Date.now()}`,
          multiUnitId,
        },
      },
      {
        delay: baseDelay,
        attempts: 3,
        priority: 7,
        forceDuplicate: false, // Respect duplicate prevention
        cooldownMinutes: 30, // 30-minute cooldown
      },
    );

    if (job) {
      console.log(
        `Queued pricing job for multi-unit ${multiUnitId} with ${startDelayMinutes} minute delay (Job ID: ${job.id})`,
      );
      const successMessage = `Successfully queued pricing trigger job for multi-unit ${multiUnitId}`;
      console.log(successMessage);
      await this.postToSlack(
        `:white_check_mark: ${successMessage}, starting in ${startDelayMinutes} minutes`,
      );

      return {
        success: true,
        message: successMessage,
        multiUnitId,
        totalListings: 1,
        queuedListings: 1,
        skippedListings: 0,
        startDelayMinutes,
      };
    } else {
      console.log(
        `Skipped pricing job for multi-unit ${multiUnitId} - already in queue or in cooldown period`,
      );
      await this.postToSlack(
        `:warning: Skipped pricing trigger for multi-unit ${multiUnitId} - duplicate or in cooldown period.`,
      );

      return {
        success: true,
        message: 'Multi-unit is in cooldown period or already queued',
        multiUnitId,
        totalListings: 1,
        queuedListings: 0,
        skippedListings: 1,
        startDelayMinutes: 0,
      };
    }
  }

  /**
   * Check which listings are already in the pricing queue to prevent duplicates
   */
  private async getAlreadyQueuedListings(
    listingIds: string[],
  ): Promise<string[]> {
    try {
      const alreadyQueued: string[] = [];

      for (const listingId of listingIds) {
        const isProcessing =
          await this.pricingSyncQueueService.isListingBeingProcessed(listingId);
        if (isProcessing) {
          alreadyQueued.push(listingId);
        }
      }

      return alreadyQueued;
    } catch (error) {
      console.error('Error checking queued listings:', error);
      return []; // If error, allow all to be queued to avoid missing jobs
    }
  }

  findAll() {
    return `This action returns all notifications`;
  }

  findOne(id: number) {
    return `This action returns a #${id} notification`;
  }

  update(id: number) {
    return `This action updates a #${id} notification`;
  }

  remove(id: number) {
    return `This action removes a #${id} notification`;
  }

  async postToSlack(message: string, options: any = {}) {
    try {
      // Find the pricing-notifications channel
      let channels = [];
      let cursor: string | undefined;
      do {
        const response: WebAPICallResult =
          await this.slackClient.conversations.list({
            types: 'public_channel,private_channel',
            limit: 1000,
            cursor: cursor,
          });
        // @ts-expect-error - test
        channels = channels.concat(response.channels as any[]);
        cursor = response.response_metadata?.next_cursor;
      } while (cursor);

      const channel = channels.find((c) => c.name === 'pricing-notifications');
      if (!channel) {
        throw new HttpException(
          `Channel 'pricing-notifications' not found.`,
          HttpStatus.NOT_FOUND,
        );
      }

      // Check if the bot is a member of the channel
      const infoResponse = await this.slackClient.conversations.info({
        channel: channel.id,
      });
      if (!(infoResponse.channel as any).is_member) {
        try {
          await this.slackClient.conversations.join({ channel: channel.id });
        } catch (error) {
          if (error.data && error.data.error === 'not_in_channel') {
            throw new HttpException(
              `Bot cannot join private channel 'pricing-notifications'. Invite the bot first.`,
              HttpStatus.FORBIDDEN,
            );
          } else {
            throw new HttpException(
              `Error joining channel: ${error.data.error}`,
              HttpStatus.INTERNAL_SERVER_ERROR,
            );
          }
        }
      }

      // Send the message with optional blocks
      const messageOptions: any = {
        channel: channel.id,
        text: message,
      };

      // Add blocks if provided in options
      if (options.blocks) {
        messageOptions.blocks = options.blocks;
      }

      await this.slackClient.chat.postMessage(messageOptions);

      return { message: 'Message sent successfully' };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      if (error.data) {
        throw new HttpException(
          `Slack API error: ${error.data.error}`,
          HttpStatus.INTERNAL_SERVER_ERROR,
        );
      }
      throw new HttpException(
        `Slack API error: ${error.message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async sendMessageToChannel(
    message: string,
    channelName: string,
  ): Promise<void> {
    try {
      // Retrieve all channels (public and private) with pagination
      let channels = [];
      let cursor: string | undefined;
      do {
        const response: WebAPICallResult =
          await this.slackClient.conversations.list({
            types: 'public_channel,private_channel',
            limit: 1000,
            cursor: cursor,
          });
        // @ts-expect-error - test
        channels = channels.concat(response.channels as any[]);
        cursor = response.response_metadata?.next_cursor;
      } while (cursor);

      // Find the channel by name
      const channel = channels.find((c) => c.name === channelName);
      if (!channel) {
        throw new HttpException(
          `Channel '${channelName}' not found.`,
          HttpStatus.NOT_FOUND,
        );
      }
      const channelId = channel.id;

      // Check if the bot is a member of the channel
      const infoResponse = await this.slackClient.conversations.info({
        channel: channelId,
      });
      if (!(infoResponse.channel as any).is_member) {
        try {
          await this.slackClient.conversations.join({ channel: channelId });
        } catch (error) {
          if (error.data && error.data.error === 'not_in_channel') {
            throw new HttpException(
              `Bot cannot join private channel '${channelName}'. Invite the bot first.`,
              HttpStatus.FORBIDDEN,
            );
          } else {
            throw new HttpException(
              `Error joining channel: ${error.data.error}`,
              HttpStatus.INTERNAL_SERVER_ERROR,
            );
          }
        }
      }

      // Send the message
      await this.slackClient.chat.postMessage({
        channel: channelId,
        text: message,
      });
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      if (error.data) {
        throw new HttpException(
          `Slack API error: ${error.data.error}`,
          HttpStatus.INTERNAL_SERVER_ERROR,
        );
      }
      throw new HttpException(
        `Unexpected error: ${error.message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * Creates an ASCII table from an array of objects
   * @param data Array of objects with consistent keys
   * @returns Formatted ASCII table string
   */
  private createAsciiTable(data: Record<string, any>[]): string {
    if (!data || data.length === 0) {
      return 'No data provided';
    }

    // Extract headers from the first object's keys
    const headers = Object.keys(data[0]);

    // Calculate the maximum width for each column
    const columnWidths = headers.map((header) =>
      Math.max(
        ...data.map((row) => row[header]?.toString().length || 0),
        header.length,
      ),
    );

    // Create the divider
    const divider =
      '+' +
      headers.map((_, i) => '-'.repeat(columnWidths[i] + 2)).join('+') +
      '+';

    // Create the header row
    const headerRow =
      '|' +
      headers
        .map((header, i) => ` ${header.padEnd(columnWidths[i])} `)
        .join('|') +
      '|';

    // Generate each row of data
    const rows = data.map(
      (row) =>
        '|' +
        headers
          .map(
            (header, i) =>
              ` ${(row[header]?.toString() || '').padEnd(columnWidths[i])} `,
          )
          .join('|') +
        '|',
    );

    // Assemble the full table
    return [divider, headerRow, divider, ...rows, divider].join('\n');
  }

  /**
   * Sends a table message to a Slack channel
   * @param channelName Name of the channel to send to
   * @param data Array of objects to display in table format
   * @param title Optional title for the table
   * @returns Response from Slack API
   */
  async sendTableMessage(
    channelName: string,
    data: Record<string, any>[],
    title?: string,
  ): Promise<WebAPICallResult> {
    try {
      // Create the ASCII table
      const tableString = this.createAsciiTable(data);
      const codeBlock = `\`\`\`${tableString}\`\`\``;

      // Build the blocks structure
      const blocks: any[] = [];

      if (title) {
        blocks.push({
          text: {
            emoji: true,
            text: title,
            type: 'plain_text',
          },
          type: 'header',
        });
      }

      blocks.push({
        type: 'section',
        fields: [
          {
            type: 'mrkdwn',
            text: codeBlock,
          },
        ],
      });

      // Find the channel ID
      let channels = [];
      let cursor: string | undefined;
      do {
        const response: WebAPICallResult =
          await this.slackClient.conversations.list({
            types: 'public_channel,private_channel',
            limit: 1000,
            cursor: cursor,
          });
        // @ts-expect-error - test
        channels = channels.concat(response.channels as any[]);
        cursor = response.response_metadata?.next_cursor;
      } while (cursor);

      const channel = channels.find((c) => c.name === channelName);
      if (!channel) {
        throw new HttpException(
          `Channel '${channelName}' not found.`,
          HttpStatus.NOT_FOUND,
        );
      }

      // Send the message with blocks
      return await this.slackClient.chat.postMessage({
        channel: channel.id,
        blocks: blocks,
        text: title || 'Table Data', // Fallback text
      });
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      if (error.data) {
        throw new HttpException(
          `Slack API error: ${error.data.error}`,
          HttpStatus.INTERNAL_SERVER_ERROR,
        );
      }
      throw new HttpException(
        `Unexpected error sending table message: ${error.message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * Sends a table message using webhook URL
   * @param data Array of objects to display in table format
   * @param title Optional title for the table
   * @param webhookUrl Optional webhook URL (defaults to pricing alert webhook)
   * @returns Response from webhook
   */
  async postTableToSlack(
    data: Record<string, any>[],
    title?: string,
    webhookUrl?: string,
  ) {
    const url = webhookUrl || keys.slackPricingAlert;

    // Create the ASCII table
    const tableString = this.createAsciiTable(data);
    const codeBlock = `\`\`\`${tableString}\`\`\``;

    // Build the blocks structure
    const blocks: any[] = [];

    if (title) {
      blocks.push({
        text: {
          emoji: true,
          text: title,
          type: 'plain_text',
        },
        type: 'header',
      });
    }

    blocks.push({
      type: 'section',
      fields: [
        {
          type: 'mrkdwn',
          text: codeBlock,
        },
      ],
    });

    try {
      const response = await firstValueFrom(
        this.httpService.post(
          url,
          {
            blocks: blocks,
            text: title || 'Table Data', // Fallback text
          },
          {
            headers: {
              'Content-Type': 'application/json',
            },
          },
        ),
      );

      return response.data;
    } catch (error) {
      throw new HttpException(
        `Slack webhook error: ${error.message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async handleSlackInteractivePayload(payload: any) {
    const parsedPayload = JSON.parse(payload);

    // Handle button clicks
    if (parsedPayload.type === 'block_actions') {
      const action = parsedPayload.actions[0];
      const value = JSON.parse(action.value);

      switch (action.action_id) {
        case 'trigger_pricing_confirm':
          // Queue pricing trigger jobs with 30-minute delays
          await this.queuePricingTriggerJobs(value.listingIds);
          await this.postToSlack(
            `:hourglass: Price update queued for ${value.listingIds.length} listings: ${value.listingIds.join(', ')}.`,
          );
          break;

        case 'trigger_pricing_ignore':
          // await this.slackClient.chat.postMessage({
          //   channel: parsedPayload.channel.id,
          //   text: `:mute: Price update ignored for ${value.listingIds.length} listings`,
          // });
          break;
      }
    }

    return { ok: true };
  }

  async handleSlackInteraction(
    signature: string,
    timestamp: string,
    rawBody: Buffer,
    parsedBody: any,
  ) {
    // Verify request signature
    // const baseString = `v0:${timestamp}:${rawBody.toString()}`;
    // const mySignature =
    //   'v0=' +
    //   createHmac('sha256', keys.slackSigningSecret)
    //     .update(baseString)
    //     .digest('hex');

    // if (mySignature !== signature) {
    //   throw new HttpException('Invalid signature', HttpStatus.UNAUTHORIZED);
    // }

    // Handle interactive payload
    if (parsedBody.payload) {
      return this.handleSlackInteractivePayload(parsedBody.payload);
    }

    return { ok: true };
  }
}
