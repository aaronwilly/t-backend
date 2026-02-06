import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type KeycafeKeyTagDocument = KeycafeKeyTag & Document;

/**
 * Schema for managing tags on KeyCafe keys
 * Tags allow flexible categorization of keys (cleaner, storage, maintenance, etc.)
 * Also tracks key issues for quick filtering and resolution
 */
@Schema({ timestamps: true, collection: 'keycafe_key_tags' })
export class KeycafeKeyTag {
  @Prop({ required: true, unique: true, index: true })
  key_id: number;

  @Prop({ required: true })
  internal_name: string; // The key name from KeyCafe

  @Prop({ required: true, type: [String], index: true })
  tags: string[]; // Array of tags: ["cleaner", "storage", "maintenance", etc.]

  @Prop({ required: false })
  building: string; // Building where this key belongs

  @Prop({ required: false })
  city: string; // City where this key is located

  @Prop({ required: false })
  notes: string; // Additional notes about this key

  @Prop({ required: false })
  updated_by: string; // User who last updated the tags

  // ===============================
  // ISSUE TRACKING FIELDS
  // ===============================

  @Prop({ required: false, index: true })
  issue_code: string | null; // ISSUE_1, ISSUE_2, ISSUE_3, ISSUE_4, ISSUE_CLEANER_1, ISSUE_CLEANER_2, ISSUE_CLEANER_3, or null if no issue

  @Prop({ required: false })
  issue_reason: string | null; // Human-readable explanation of the issue

  @Prop({ required: false })
  issue_detected_at: Date | null; // When the issue was first detected

  @Prop({ required: false })
  last_checked_at: Date | null; // When the key was last checked for issues

  @Prop({ required: false })
  reservation_id: string | null; // Related reservation if applicable

  @Prop({ required: false, default: false })
  is_in_box: boolean; // Whether the key is currently in the box

  @Prop({ required: false })
  current_box_name: string | null; // The box name where key currently is (if in box)

  @Prop({ required: false })
  expected_box_name: string | null; // The box name where key should be (for filtering)
}

export const KeycafeKeyTagSchema = SchemaFactory.createForClass(KeycafeKeyTag);

// Add indexes for efficient querying
KeycafeKeyTagSchema.index({ tags: 1, building: 1 });
KeycafeKeyTagSchema.index({ tags: 1, city: 1 });
KeycafeKeyTagSchema.index({ issue_code: 1 }); // For filtering keys with issues
KeycafeKeyTagSchema.index({ building: 1, issue_code: 1 }); // For building-specific issue filtering
