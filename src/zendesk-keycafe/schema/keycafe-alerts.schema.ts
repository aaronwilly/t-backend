import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type KeycafeAlertLogDocument = KeycafeAlertLog & Document;

@Schema({ timestamps: true, collection: 'keycafe_alert_logs' })
export class KeycafeAlertLog {
  @Prop({ required: false }) reservation_id: string; // Optional for VACANT_UNIT_NO_KEY, CLEANER_KEY_MISSING, STORAGE_KEY_MISSING
  @Prop({ required: true })
  type:
    | 'CHECKOUT_MISSED'
    | 'CHECKIN_KEY_MISSING'
    | 'VACANT_UNIT_NO_KEY'
    | 'CLEANER_KEY_MISSING'
    | 'STORAGE_KEY_MISSING'
    | 'GUEST_KEY_IN_BOX';
  @Prop({ required: true }) internal_name: string;
  @Prop({ required: true }) key_id: number;
  @Prop({ required: true }) message: string;
  @Prop({ default: 1 }) count: number;
  @Prop({ required: false }) city: string; // For filtering alerts by city
  @Prop({ required: false }) building: string; // For filtering alerts by building

  // Alert Management Fields
  @Prop({
    required: true,
    enum: ['active', 'resolved', 'suppressed'],
    default: 'active',
  })
  status: 'active' | 'resolved' | 'suppressed';

  @Prop({ required: false }) resolved_by: string;
  @Prop({ required: false }) resolved_at: Date;
  @Prop({ required: false }) notes: string;
  @Prop({ default: true }) slack_enabled: boolean;
}

export const KeycafeAlertLogSchema =
  SchemaFactory.createForClass(KeycafeAlertLog);

// Suppression Rules Schema
export type KeycafeSuppressionRuleDocument = KeycafeSuppressionRule & Document;

@Schema({ timestamps: true, collection: 'keycafe_suppression_rules' })
export class KeycafeSuppressionRule {
  @Prop({
    required: true,
    enum: [
      'CHECKOUT_MISSED',
      'CHECKIN_KEY_MISSING',
      'VACANT_UNIT_NO_KEY',
      'GUEST_KEY_IN_BOX',
    ],
  })
  alert_type:
    | 'CHECKOUT_MISSED'
    | 'CHECKIN_KEY_MISSING'
    | 'VACANT_UNIT_NO_KEY'
    | 'GUEST_KEY_IN_BOX';

  @Prop({ required: false }) internal_name: string; // Suppress for specific property
  @Prop({ required: false }) key_id: number; // Suppress for specific key
  @Prop({ required: false }) building: string; // Suppress for specific building
  @Prop({ required: false }) city: string; // Suppress for specific city

  @Prop({ required: true }) reason: string;
  @Prop({ required: true }) created_by: string;
  @Prop({ required: true, default: true }) is_active: boolean;
  @Prop({ required: false }) expires_at: Date; // Optional expiration date
}

export const KeycafeSuppressionRuleSchema = SchemaFactory.createForClass(
  KeycafeSuppressionRule,
);
