import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type ScraperExceptionDocument = HydratedDocument<ScraperException>;

export enum ScraperExceptionSource {
  AIRBNB = 'airbnb',
  SCRAPE_REQUEST = 'scrape_request',
  RANK_HISTORY = 'rank_history',
}

@Schema({ timestamps: true })
export class ScraperException {
  @Prop({
    type: String,
    enum: ScraperExceptionSource,
    required: true,
  })
  source: ScraperExceptionSource;

  @Prop({
    type: String,
    required: true,
  })
  message: string;

  @Prop({
    type: String,
  })
  stack?: string;

  @Prop({
    type: Object,
  })
  metadata?: Record<string, any>;

  @Prop({
    type: Date,
    default: Date.now,
  })
  timestamp: Date;

  @Prop({
    type: String,
  })
  requestId?: string;
}

export const ScraperExceptionSchema =
  SchemaFactory.createForClass(ScraperException);
