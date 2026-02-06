import {
  IsString,
  IsOptional,
  IsBoolean,
  IsObject,
  IsArray,
  IsEnum,
  IsNumber,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ThemeStatus,
  ComponentType,
  BindingExpression,
} from '../schemas/recommendation-theme.schema';

// ═══════════════════════════════════════════════════════════════════════════
// NESTED DTOs
// ═══════════════════════════════════════════════════════════════════════════

export class ClassIfConditionDto {
  @ApiProperty({ description: 'Condition for the class' })
  @IsObject()
  condition: BindingExpression;

  @ApiProperty({ description: 'Class to apply if condition is true' })
  @IsString()
  class: string;

  @ApiPropertyOptional({ description: 'Class to apply if condition is false' })
  @IsString()
  @IsOptional()
  else?: string;
}

export class StyleDefinitionDto {
  @ApiPropertyOptional({ description: 'Tailwind classes' })
  @IsString()
  @IsOptional()
  class?: string;

  @ApiPropertyOptional({ description: 'Responsive classes for small screens' })
  @IsString()
  @IsOptional()
  sm?: string;

  @ApiPropertyOptional({ description: 'Responsive classes for medium screens' })
  @IsString()
  @IsOptional()
  md?: string;

  @ApiPropertyOptional({ description: 'Responsive classes for large screens' })
  @IsString()
  @IsOptional()
  lg?: string;

  @ApiPropertyOptional({
    description: 'Dynamic class based on condition',
    type: [ClassIfConditionDto],
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ClassIfConditionDto)
  @IsOptional()
  classIf?: ClassIfConditionDto[];

  @ApiPropertyOptional({ description: 'Inline styles' })
  @IsObject()
  @IsOptional()
  css?: Record<string, string | BindingExpression>;
}

export class ActionDefinitionDto {
  @ApiProperty({
    description: 'Action type',
    enum: ['openModal', 'closeModal', 'navigate', 'toggle'],
  })
  @IsString()
  action: 'openModal' | 'closeModal' | 'navigate' | 'toggle';

  @ApiPropertyOptional({ description: 'Target element or route' })
  @IsString()
  @IsOptional()
  target?: string;

  @ApiPropertyOptional({ description: 'Payload with binding expressions' })
  @IsObject()
  @IsOptional()
  payload?: Record<string, BindingExpression>;
}

export class EachDefinitionDto {
  @ApiProperty({ description: 'Source binding expression' })
  @IsObject()
  source: BindingExpression;

  @ApiProperty({ description: 'Variable name for each item' })
  @IsString()
  as: string;

  @ApiPropertyOptional({ description: 'Optional index variable' })
  @IsString()
  @IsOptional()
  index?: string;
}

export class ComponentNodeDto {
  @ApiPropertyOptional({
    description: 'Component type from registry',
  })
  @IsString()
  @IsOptional()
  type?: ComponentType;

  @ApiPropertyOptional({ description: 'Static props' })
  @IsObject()
  @IsOptional()
  props?: Record<string, any>;

  @ApiPropertyOptional({ description: 'Dynamic bindings - paths to data' })
  @IsObject()
  @IsOptional()
  bind?: Record<string, BindingExpression>;

  @ApiPropertyOptional({ description: 'Styling', type: StyleDefinitionDto })
  @ValidateNested()
  @Type(() => StyleDefinitionDto)
  @IsOptional()
  style?: StyleDefinitionDto;

  @ApiPropertyOptional({ description: 'Event handlers' })
  @IsObject()
  @IsOptional()
  on?: Record<string, ActionDefinitionDto>;

  @ApiPropertyOptional({
    description: 'Children components',
    type: [ComponentNodeDto],
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ComponentNodeDto)
  @IsOptional()
  children?: ComponentNodeDto[];

  @ApiPropertyOptional({ description: 'Conditional rendering' })
  @IsOptional()
  if?: BindingExpression;

  @ApiPropertyOptional({
    description: 'Loop rendering',
    type: EachDefinitionDto,
  })
  @ValidateNested()
  @Type(() => EachDefinitionDto)
  @IsOptional()
  each?: EachDefinitionDto;

  @ApiPropertyOptional({ description: 'Reference to a definition' })
  @IsString()
  @IsOptional()
  use?: string;

  @ApiPropertyOptional({ description: 'Props to pass when using a definition' })
  @IsObject()
  @IsOptional()
  with?: Record<string, BindingExpression>;
}

// ═══════════════════════════════════════════════════════════════════════════
// MAIN CREATE DTO
// ═══════════════════════════════════════════════════════════════════════════

export class CreateRecommendationThemeDto {
  @ApiProperty({
    description: 'Theme name',
    example: 'Modern Dark Theme',
  })
  @IsString()
  name: string;

  @ApiPropertyOptional({
    description: 'Theme version',
    default: 1,
    minimum: 1,
  })
  @IsNumber()
  @Min(1)
  @IsOptional()
  version?: number;

  @ApiPropertyOptional({
    description: 'Theme description',
    example: 'A sleek dark theme for recommendation cards',
  })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({
    description: 'Status of the theme',
    enum: ThemeStatus,
    default: ThemeStatus.DRAFT,
  })
  @IsEnum(ThemeStatus)
  @IsOptional()
  status?: ThemeStatus;

  @ApiPropertyOptional({
    description: 'Whether the theme is active',
    default: true,
  })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @ApiPropertyOptional({
    description: 'Global styles - custom CSS',
    example:
      '.recommendation-card { border-radius: 12px; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1); }',
  })
  @IsString()
  @IsOptional()
  styles?: string;

  @ApiPropertyOptional({
    description: 'External font URLs',
    example: [
      'https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap',
    ],
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  fonts?: string[];

  @ApiPropertyOptional({
    description: 'External script URLs',
    example: [],
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  scripts?: string[];

  @ApiProperty({
    description: 'Handlebars HTML template string',
    example:
      '<!DOCTYPE html><html><body><h1>{{city}}</h1>{{#each recommendations}}<div>{{name}}</div>{{/each}}</body></html>',
  })
  @IsString()
  template: string;

  @ApiPropertyOptional({
    description:
      'Component definitions (keyed by component name) - DEPRECATED: Use template instead',
  })
  @IsObject()
  @IsOptional()
  definitions?: Record<string, ComponentNodeDto>;

  @ApiPropertyOptional({
    description: 'Preview image URL',
    example: 'https://example.com/theme-preview.png',
  })
  @IsString()
  @IsOptional()
  previewImageUrl?: string;

  @ApiPropertyOptional({
    description: 'Tags for categorization',
    example: ['dark', 'modern', 'minimal'],
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  tags?: string[];

  @ApiPropertyOptional({ description: 'Additional metadata' })
  @IsObject()
  @IsOptional()
  metadata?: Record<string, any>;

  @ApiPropertyOptional({
    description: 'Author/creator of the theme',
    example: 'AI Generator',
  })
  @IsString()
  @IsOptional()
  author?: string;
}
