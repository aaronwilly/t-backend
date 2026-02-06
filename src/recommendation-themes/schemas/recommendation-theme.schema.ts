import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

// ═══════════════════════════════════════════════════════════════════════════
// COMPONENT TYPE ENUM
// ═══════════════════════════════════════════════════════════════════════════

export type ComponentType =
  // Primitives
  | 'Box'
  | 'Text'
  | 'Heading'
  | 'Image'
  | 'Icon'
  | 'Link'
  | 'Button'
  | 'RawHtml'
  // Layout
  | 'Stack'
  | 'HStack'
  | 'VStack'
  | 'Grid'
  | 'Flex'
  | 'Center'
  | 'ScrollArea'
  | 'Divider'
  | 'Spacer'
  | 'Container'
  // Data
  | 'Fragment'
  | 'Slot'
  // Composite
  | 'Card'
  | 'Badge'
  | 'Modal'
  | 'Overlay';

// ═══════════════════════════════════════════════════════════════════════════
// BINDING EXPRESSION TYPES
// ═══════════════════════════════════════════════════════════════════════════

export type BindingExpression =
  | string // Simple path: "data.for_you"
  | { path: string } // Explicit path
  | { template: string } // Template string: "Hello, {{data.name}}!"
  | { concat: BindingExpression[] } // Concatenation
  | { fallback: [BindingExpression, any] } // Fallback value
  | { eq: [BindingExpression, any] } // Equality check
  | { not: BindingExpression }; // Negation

// ═══════════════════════════════════════════════════════════════════════════
// ACTION DEFINITION
// ═══════════════════════════════════════════════════════════════════════════

@Schema({ _id: false })
export class ActionDefinition {
  @ApiProperty({
    description: 'Action type',
    enum: ['openModal', 'closeModal', 'navigate', 'toggle'],
  })
  @Prop({ required: true })
  action: 'openModal' | 'closeModal' | 'navigate' | 'toggle';

  @ApiPropertyOptional({ description: 'Target element or route' })
  @Prop()
  target?: string;

  @ApiPropertyOptional({ description: 'Payload with binding expressions' })
  @Prop({ type: Object })
  payload?: Record<string, BindingExpression>;
}

export const ActionDefinitionSchema =
  SchemaFactory.createForClass(ActionDefinition);

// ═══════════════════════════════════════════════════════════════════════════
// STYLE DEFINITION
// ═══════════════════════════════════════════════════════════════════════════

@Schema({ _id: false })
export class ClassIfCondition {
  @ApiProperty({ description: 'Condition for the class' })
  @Prop({ type: Object, required: true })
  condition: BindingExpression;

  @ApiProperty({ description: 'Class to apply if condition is true' })
  @Prop({ required: true })
  class: string;

  @ApiPropertyOptional({
    description: 'Class to apply if condition is false',
  })
  @Prop()
  else?: string;
}

export const ClassIfConditionSchema =
  SchemaFactory.createForClass(ClassIfCondition);

@Schema({ _id: false })
export class StyleDefinition {
  @ApiPropertyOptional({ description: 'Tailwind classes' })
  @Prop()
  class?: string;

  @ApiPropertyOptional({ description: 'Responsive classes for small screens' })
  @Prop()
  sm?: string;

  @ApiPropertyOptional({ description: 'Responsive classes for medium screens' })
  @Prop()
  md?: string;

  @ApiPropertyOptional({ description: 'Responsive classes for large screens' })
  @Prop()
  lg?: string;

  @ApiPropertyOptional({
    description: 'Dynamic class based on condition',
    type: [ClassIfCondition],
  })
  @Prop({ type: [ClassIfConditionSchema] })
  classIf?: ClassIfCondition[];

  @ApiPropertyOptional({ description: 'Inline styles' })
  @Prop({ type: Object })
  css?: Record<string, string | BindingExpression>;
}

export const StyleDefinitionSchema =
  SchemaFactory.createForClass(StyleDefinition);

// ═══════════════════════════════════════════════════════════════════════════
// EACH DEFINITION (for loop rendering)
// ═══════════════════════════════════════════════════════════════════════════

@Schema({ _id: false })
export class EachDefinition {
  @ApiProperty({ description: 'Source binding expression' })
  @Prop({ type: Object, required: true })
  source: BindingExpression;

  @ApiProperty({ description: 'Variable name for each item' })
  @Prop({ required: true })
  as: string;

  @ApiPropertyOptional({ description: 'Optional index variable' })
  @Prop()
  index?: string;
}

export const EachDefinitionSchema =
  SchemaFactory.createForClass(EachDefinition);

// ═══════════════════════════════════════════════════════════════════════════
// COMPONENT NODE
// ═══════════════════════════════════════════════════════════════════════════

@Schema({ _id: false })
export class ComponentNode {
  @ApiPropertyOptional({
    description: 'Component type from registry',
  })
  @Prop()
  type?: ComponentType;

  @ApiPropertyOptional({ description: 'Static props' })
  @Prop({ type: Object })
  props?: Record<string, any>;

  @ApiPropertyOptional({ description: 'Dynamic bindings - paths to data' })
  @Prop({ type: Object })
  bind?: Record<string, BindingExpression>;

  @ApiPropertyOptional({ description: 'Styling', type: StyleDefinition })
  @Prop({ type: StyleDefinitionSchema })
  style?: StyleDefinition;

  @ApiPropertyOptional({ description: 'Event handlers' })
  @Prop({ type: Object })
  on?: Record<string, ActionDefinition>;

  @ApiPropertyOptional({
    description: 'Children components',
    type: [Object],
  })
  @Prop({ type: [Object] })
  children?: ComponentNode[];

  @ApiPropertyOptional({ description: 'Conditional rendering' })
  @Prop({ type: Object })
  if?: BindingExpression;

  @ApiPropertyOptional({
    description: 'Loop rendering',
    type: EachDefinition,
  })
  @Prop({ type: EachDefinitionSchema })
  each?: EachDefinition;

  @ApiPropertyOptional({ description: 'Reference to a definition' })
  @Prop()
  use?: string;

  @ApiPropertyOptional({ description: 'Props to pass when using a definition' })
  @Prop({ type: Object })
  with?: Record<string, BindingExpression>;
}

export const ComponentNodeSchema = SchemaFactory.createForClass(ComponentNode);

// ═══════════════════════════════════════════════════════════════════════════
// TEMPLATE SCHEMA (Main Document)
// ═══════════════════════════════════════════════════════════════════════════

export enum ThemeStatus {
  DRAFT = 'draft',
  ACTIVE = 'active',
  INACTIVE = 'inactive',
  ARCHIVED = 'archived',
}

@Schema({
  collection: 'recommendation_themes',
  timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
})
export class RecommendationTheme extends Document {
  @ApiProperty({ description: 'Theme name' })
  @Prop({ required: true, maxlength: 200 })
  name: string;

  @ApiProperty({ description: 'Theme version' })
  @Prop({ required: true, default: 1 })
  version: number;

  @ApiPropertyOptional({ description: 'Theme description' })
  @Prop({ maxlength: 1000 })
  description?: string;

  @ApiPropertyOptional({
    description: 'Status of the theme',
    enum: ThemeStatus,
  })
  @Prop({ enum: ThemeStatus, default: ThemeStatus.DRAFT })
  status: ThemeStatus;

  @ApiProperty({ description: 'Whether the theme is active' })
  @Prop({ default: true })
  is_active: boolean;

  @ApiPropertyOptional({ description: 'Global styles - custom CSS' })
  @Prop({ type: String })
  styles?: string;

  @ApiPropertyOptional({
    description: 'External font URLs',
    type: [String],
  })
  @Prop({ type: [String], default: [] })
  fonts?: string[];

  @ApiPropertyOptional({
    description: 'External script URLs',
    type: [String],
  })
  @Prop({ type: [String], default: [] })
  scripts?: string[];

  @ApiProperty({
    description: 'Handlebars HTML template string',
  })
  @Prop({ type: String, required: true })
  template: string;

  @ApiPropertyOptional({
    description:
      'Component definitions (keyed by component name) - DEPRECATED: Use template instead',
  })
  @Prop({ type: Object })
  definitions?: Record<string, ComponentNode>;

  @ApiPropertyOptional({
    description: 'Preview image URL',
  })
  @Prop({ maxlength: 500 })
  preview_image_url?: string;

  @ApiPropertyOptional({
    description: 'Tags for categorization',
    type: [String],
  })
  @Prop({ type: [String], default: [] })
  tags?: string[];

  @ApiPropertyOptional({ description: 'Additional metadata' })
  @Prop({ type: Object, default: {} })
  metadata?: Record<string, any>;

  @ApiPropertyOptional({ description: 'Author/creator of the theme' })
  @Prop({ maxlength: 200 })
  author?: string;

  @ApiProperty({ description: 'Creation timestamp' })
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  updated_at: Date;
}

export const RecommendationThemeSchema =
  SchemaFactory.createForClass(RecommendationTheme);

// Add indexes for better query performance
RecommendationThemeSchema.index({ name: 1 });
RecommendationThemeSchema.index({ status: 1 });
RecommendationThemeSchema.index({ is_active: 1 });
RecommendationThemeSchema.index({ tags: 1 });
RecommendationThemeSchema.index({ created_at: -1 });
