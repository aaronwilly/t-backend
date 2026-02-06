import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type PricingSnapshotDocument = HydratedDocument<PricingSnapshot>;

@Schema({ timestamps: true })
export class PricingSnapshot {
  @Prop({ required: true })
  propertyId: string;

  @Prop({ required: true })
  snapshotDate: Date;

  @Prop({ required: true, type: Object })
  pricingData: Record<string, any>;

  @Prop({ default: null })
  notes: string | null;

  @Prop({ default: 'daily' })
  snapshotType: string; // 'daily', 'weekly', 'monthly', etc.

  @Prop()
  createdAt: Date;

  @Prop()
  updatedAt: Date;
}

export const PricingSnapshotSchema =
  SchemaFactory.createForClass(PricingSnapshot);

PricingSnapshotSchema.index({ propertyId: 1, snapshotDate: 1 });
PricingSnapshotSchema.index({ snapshotDate: 1 });
