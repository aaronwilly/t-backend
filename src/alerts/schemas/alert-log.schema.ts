// src/alerts/schemas/alert-log.schema.ts
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { AlertType } from './alert.schema';

export type AlertLogDocument = AlertLog & Document;

export enum LogStatus {
  PASSED = 'passed',
  FAILED = 'failed',
  ERROR = 'error',
}

@Schema({ timestamps: true })
export class AlertLog {
  /** Reference to the Alert that was executed */
  @Prop({ type: Types.ObjectId, ref: 'Alert', required: true, index: true })
  alertId: Types.ObjectId;

  /** Type of alert that was executed */
  @Prop({ enum: AlertType, required: true, index: true })
  alertType: AlertType;

  /** When this alert check was executed */
  @Prop({ required: true, index: true })
  runAt: Date;

  /** The specific property ID that was checked */
  @Prop({ required: true, index: true })
  propertyId: string;

  /** Result status of the alert check */
  @Prop({ enum: LogStatus, required: true, index: true })
  status: LogStatus;

  /** Actual value found during the check */
  @Prop()
  actualValue?: number;

  /** Expected/target value for comparison */
  @Prop()
  expectedValue?: number;

  /** Calculated difference between actual and expected */
  @Prop()
  delta?: number;

  /** Error message if status is ERROR */
  @Prop()
  errorMessage?: string;

  /** When this alert was resolved (if it failed) */
  @Prop()
  isResolved?: boolean;

  /** When this alert was resolved (if it failed) */
  @Prop()
  resolvedAt?: Date;

  /** Resolution notes */
  @Prop()
  resolutionNote?: string;
}

export const AlertLogSchema = SchemaFactory.createForClass(AlertLog);

// Add compound indexes for efficient querying
AlertLogSchema.index({ alertId: 1, runAt: -1 });
AlertLogSchema.index({ status: 1, runAt: -1 });
AlertLogSchema.index({ propertyId: 1, runAt: -1 });
AlertLogSchema.index({ alertId: 1, status: 1, runAt: -1 });
AlertLogSchema.index({ alertType: 1, runAt: -1 });
AlertLogSchema.index({ alertType: 1, status: 1, runAt: -1 });

// Add index for unresolved failed alerts
AlertLogSchema.index(
  {
    status: 1,
    resolvedAt: 1,
    runAt: -1,
  },
  {
    partialFilterExpression: {
      status: LogStatus.FAILED,
      resolvedAt: { $exists: false },
    },
  },
);
