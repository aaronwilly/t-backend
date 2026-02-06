// src/alerts/schemas/alert.schema.ts
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose, { Document } from 'mongoose';
import { User } from 'src/users/schemas/user.schema';

export type AlertDocument = Alert & Document;

export enum AlertType {
  VACANCY_MISMATCH = 'vacancy_mismatch',
  VACANCY_MISMATCH_WEEKENDS = 'vacancy_mismatch_weekends',
  VACANCY_MISMATCH_WEEKDAYS = 'vacancy_mismatch_weekdays',
  VACANCY_MISMATCH_EVENTS = 'vacancy_mismatch_events',
  VACANCY_MISMATCH_NON_EVENTS = 'vacancy_mismatch_non_events',
  BOOKING_VELOCITY = 'booking_velocity',
  SHORT_STAY_PRICES_REACHING_GLOBAL_MINIMUM = 'Short stay prices reaching global minimum',
  FAR_STAYS_PRICES_AT_MINIMUM = 'Far stays prices at minimum',
  EXTREME_NEGATIVE_STICKY = 'Extreme negative sticky',
}

export enum FrequencyType {
  DAILY = 'Daily',
  WEEKLY = 'Weekly',
  CUSTOM = 'Custom',
}

@Schema({ timestamps: true })
export class Alert {
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true })
  owner: User;

  @Prop({ enum: AlertType, required: true })
  alertType: AlertType;

  @Prop({ enum: FrequencyType, required: true })
  frequency: FrequencyType;

  /** Only for "Custom" frequency - days like ['Mon', 'Tue', 'Wed'] */
  @Prop({ type: [String], default: undefined })
  daysOfWeek?: string[];

  /** Array of property/multiunit IDs */
  @Prop({ type: [String], required: true })
  properties: string[];

  @Prop({ required: true, default: 10 })
  threshold: number;

  @Prop({ required: true, default: 30 })
  range: number;

  /** Local 24-hour time format (e.g., "14:30") */
  @Prop({ required: true })
  hour24localTime: string;

  /** UTC 24-hour time format (e.g., "09:30 UTC") */
  @Prop({ required: true })
  hour24UTC: string;

  /** IANA timezone name (e.g., "Asia/Karachi", "America/New_York") */
  @Prop({ required: true })
  timeZoneOffset: string;

  @Prop({ default: true })
  isActive: boolean;

  /** Track when this alert was last executed */
  @Prop({ type: Date })
  lastExecutedAt?: Date;

  /** Track next scheduled execution time */
  @Prop({ type: Date })
  nextExecutionAt?: Date;

  /** Count of successful executions */
  @Prop({ default: 0 })
  successCount: number;

  /** Count of failed executions */
  @Prop({ default: 0 })
  failureCount: number;
}

export const AlertSchema = SchemaFactory.createForClass(Alert);

// Add indexes for better query performance
AlertSchema.index({ owner: 1, isActive: 1 });
AlertSchema.index({ nextExecutionAt: 1, isActive: 1 });
AlertSchema.index({ alertType: 1, frequency: 1 });
