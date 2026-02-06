import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type ScrapeRequestDocument = HydratedDocument<ScrapeRequest>;

export enum ScrapeRequestStatus {
  PENDING = 'pending',
  IN_PROGRESS = 'in_progress',
  FINISHED = 'finished',
  FAILED = 'failed',
}

export enum ScrapeRequestTrigger {
  API = 'api',
  CRON = 'cron',
}

@Schema({ timestamps: true })
export class ScrapeRequest {
  @Prop({
    type: String,
    enum: ScrapeRequestStatus,
    default: ScrapeRequestStatus.PENDING,
  })
  status: ScrapeRequestStatus;

  @Prop({
    type: [String],
    default: [],
  })
  scrapedUrls: string[];

  @Prop({
    type: Date,
    default: Date.now,
  })
  startTime: Date;

  @Prop({
    type: Date,
  })
  finishTime?: Date;

  @Prop({
    type: String,
    enum: ScrapeRequestTrigger,
    required: true,
  })
  trigger: ScrapeRequestTrigger;

  @Prop({
    type: [String],
    default: [],
  })
  requestedUrls?: string[];

  @Prop({
    type: String,
  })
  error?: string;
}

export const ScrapeRequestSchema = SchemaFactory.createForClass(ScrapeRequest);
