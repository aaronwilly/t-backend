import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { ApiProperty } from '@nestjs/swagger';

export enum FactLevel {
  GLOBAL = 'global',
  CITY = 'city',
  BUILDING = 'building',
  MULTI_UNIT = 'multi_unit',
  LISTING = 'listing',
  RESERVATION = 'reservation',
}

export enum FactPriority {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical',
}

export enum FactStatus {
  DRAFT = 'draft',
  ACTIVE = 'active',
  INACTIVE = 'inactive',
  ARCHIVED = 'archived',
}

// Answer schema for embedded documents
@Schema({ _id: false })
export class FactAnswer {
  @ApiProperty({ description: 'Answer content' })
  @Prop({ required: true })
  content: string;

  @ApiProperty({
    description: 'Hierarchical level of the answer',
    enum: FactLevel,
  })
  @Prop({ required: true, enum: FactLevel })
  level: FactLevel;

  @ApiProperty({
    description: 'Priority level of the answer',
    enum: FactPriority,
  })
  @Prop({ enum: FactPriority, default: FactPriority.MEDIUM })
  priority: FactPriority;

  @ApiProperty({ description: 'Status of the answer', enum: FactStatus })
  @Prop({ enum: FactStatus, default: FactStatus.ACTIVE })
  status: FactStatus;

  @ApiProperty({ description: 'Whether the answer is active' })
  @Prop({ default: true })
  is_active: boolean;

  @ApiProperty({ description: 'City IDs for this answer (array of strings)' })
  @Prop({ type: [String], default: [] })
  city_ids: string[];

  @ApiProperty({
    description: 'Building IDs for this answer (array of strings)',
  })
  @Prop({ type: [String], default: [] })
  building_ids: string[];

  @ApiProperty({
    description: 'Multi-unit IDs for this answer (array of strings)',
  })
  @Prop({ type: [String], default: [] })
  multi_unit_ids: string[];

  @ApiProperty({
    description: 'Listing IDs for this answer (array of strings)',
  })
  @Prop({ type: [String], default: [] })
  listing_ids: string[];

  @ApiProperty({ description: 'When the answer becomes effective' })
  @Prop({ type: Date })
  effective_from?: Date;

  @ApiProperty({ description: 'When the answer expires' })
  @Prop({ type: Date })
  effective_until?: Date;

  @ApiProperty({ description: 'Tags for this answer' })
  @Prop({ type: [String], default: [] })
  tags: string[];

  @ApiProperty({ description: 'Source of the answer' })
  @Prop({ maxlength: 255 })
  source?: string;

  @ApiProperty({ description: 'Source URL for verification' })
  @Prop({ maxlength: 500 })
  source_url?: string;

  @ApiProperty({ description: 'Last verification date' })
  @Prop({ type: Date })
  last_verified?: Date;

  @ApiProperty({ description: 'Language code' })
  @Prop({ maxlength: 10, default: 'en' })
  language: string;

  @ApiProperty({ description: 'Translations in other languages' })
  @Prop({ type: Object, default: {} })
  translations: Record<string, string>;

  @ApiProperty({ description: 'Usage tracking count' })
  @Prop({ default: 0 })
  usage_count: number;

  @ApiProperty({ description: 'Last usage timestamp' })
  @Prop({ type: Date })
  last_used?: Date;

  @ApiProperty({ description: 'AI categorization confidence score (0-1)' })
  @Prop({ type: Number, min: 0, max: 1 })
  categorization_confidence?: number;

  @ApiProperty({ description: 'Creation timestamp' })
  @Prop({ type: Date, default: Date.now })
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  @Prop({ type: Date, default: Date.now })
  updated_at: Date;
}

export const FactAnswerSchema = SchemaFactory.createForClass(FactAnswer);

@Schema({
  collection: 'facts',
  timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
})
export class Fact extends Document {
  @ApiProperty({ description: 'Fact title' })
  @Prop({ required: true, maxlength: 200 })
  title: string;

  @ApiProperty({
    description: 'Priority level of the fact',
    enum: FactPriority,
  })
  @Prop({ enum: FactPriority, default: FactPriority.MEDIUM })
  priority: FactPriority;

  @ApiProperty({ description: 'Status of the fact', enum: FactStatus })
  @Prop({ enum: FactStatus, default: FactStatus.ACTIVE })
  status: FactStatus;

  @ApiProperty({ description: 'Whether the fact is active' })
  @Prop({ default: true })
  is_active: boolean;

  @ApiProperty({ description: 'Categories associated with this fact' })
  @Prop({
    type: [{ type: Types.ObjectId, ref: 'FactCategory' }],
    default: [],
  })
  categories: Types.ObjectId[];

  @ApiProperty({ description: 'Array of answers for this fact' })
  @Prop({ type: [FactAnswerSchema], default: [] })
  answers: FactAnswer[];

  @ApiProperty({ description: 'Tags for better searchability' })
  @Prop({ type: [String], default: [] })
  tags: string[];

  @ApiProperty({ description: 'Additional metadata' })
  @Prop({ type: Object, default: {} })
  metadata: Record<string, any>;

  @ApiProperty({ description: 'Source of the fact' })
  @Prop({ maxlength: 255 })
  source?: string;

  @ApiProperty({ description: 'Source URL for verification' })
  @Prop({ maxlength: 500 })
  source_url?: string;

  @ApiProperty({ description: 'Expiration date of the fact' })
  @Prop({ type: Date })
  expiration_date?: Date;

  @ApiProperty({ description: 'Last verification date' })
  @Prop({ type: Date })
  last_verified?: Date;

  @ApiProperty({ description: 'Last verification time (auto-updated)' })
  @Prop({ type: Date, default: Date.now })
  last_verified_time: Date;

  @ApiProperty({
    description: 'Whether this fact overrides parent-level facts',
  })
  @Prop({ default: false })
  overrides_parent: boolean;

  @ApiProperty({ description: 'Parent fact ID if this is an override' })
  @Prop({ type: Types.ObjectId, ref: 'Fact' })
  parent_fact_id?: Types.ObjectId;

  @ApiProperty({ description: 'Language code' })
  @Prop({ maxlength: 10, default: 'en' })
  language: string;

  @ApiProperty({ description: 'Translations in other languages' })
  @Prop({ type: Object, default: {} })
  translations: Record<string, string>;

  @ApiProperty({ description: 'Usage tracking count' })
  @Prop({ default: 0 })
  usage_count: number;

  @ApiProperty({ description: 'Last usage timestamp' })
  @Prop({ type: Date })
  last_used?: Date;

  @ApiProperty({ description: 'AI categorization confidence score (0-1)' })
  @Prop({ type: Number, min: 0, max: 1 })
  categorization_confidence?: number;

  @ApiProperty({ description: 'Notes or comments about the fact' })
  @Prop({ maxlength: 10000 })
  notes?: string;

  @ApiProperty({ description: 'Creation timestamp' })
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  updated_at: Date;
}

export const FactSchema = SchemaFactory.createForClass(Fact);
