// src/pms/schemas/logs.schema.ts
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type LogDocument = HydratedDocument<Log>;
enum LogStatus {
  Success = 'success',
  Failed = 'failed',
  Info = 'info',
  Error = 'error',
  Warning = 'warning',
}

@Schema({
  timestamps: true,
})
export class Log {
  @Prop({ type: String, ref: 'Listing' })
  externalListingId: string;

  @Prop({ required: true })
  level: number;

  @Prop({ type: String, required: true })
  log: string;

  @Prop({ required: true })
  type: string;

  @Prop()
  email?: string;

  @Prop()
  pid?: string;

  @Prop({
    default: LogStatus.Info,
  })
  status?: string;

  // New fields for webhook logs
  @Prop()
  pms?: string;

  @Prop()
  accountId?: string;

  @Prop()
  reservationId?: string;

  @Prop()
  eventType?: string;
}

enum LogTypes {
  PriceSync = 'price_sync',
  PriceTrigger = 'price_trigger',
  ListingLog = 'listing_log',
  WebhookLog = 'webhook_log', // Add webhook log type
  ZendeskContact = 'zendesk_contact', // Add zendesk contact log type
}

export const LogSchema = SchemaFactory.createForClass(Log);
export { LogTypes, LogStatus };
