import {
  IsString,
  IsOptional,
  IsBoolean,
  IsObject,
  IsArray,
  IsEnum,
  IsNumber,
  Min,
  Max,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { FactLevel } from '../schemas/fact.schema';

// DTO for individual answers
export class CreateFactAnswerDto {
  @ApiProperty({
    description: 'Answer content',
    example: 'Pets are allowed with a $200 non-refundable pet fee',
  })
  @IsString()
  content: string;

  @ApiProperty({
    description: 'Hierarchical level of the answer',
    enum: FactLevel,
    example: FactLevel.CITY,
  })
  @IsEnum(FactLevel)
  level: FactLevel;

  @ApiPropertyOptional({
    description: 'Priority level of the answer',
    enum: ['low', 'medium', 'high', 'critical'],
    example: 'medium',
  })
  @IsString()
  @IsOptional()
  priority?: string;

  @ApiPropertyOptional({
    description: 'Status of the answer',
    enum: ['draft', 'active', 'inactive', 'archived'],
    example: 'active',
  })
  @IsString()
  @IsOptional()
  status?: string;

  @ApiPropertyOptional({
    description: 'Whether the answer is active',
    default: true,
  })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  // Hierarchical references - validation based on level
  @ApiPropertyOptional({
    description: 'City IDs (array of strings)',
    example: ['austin', 'dallas'],
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  cityIds?: string[];

  @ApiPropertyOptional({
    description: 'Building IDs (array of strings)',
    example: ['building-123', 'building-456'],
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  buildingIds?: string[];

  @ApiPropertyOptional({
    description: 'Multi-unit IDs (array of strings)',
    example: ['building-123', 'building-456'],
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  multiUnitIds?: string[];

  @ApiPropertyOptional({
    description: 'Listing IDs (array of strings)',
    example: ['listing-456', 'listing-789'],
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  listingIds?: string[];

  @ApiPropertyOptional({ description: 'When the answer becomes effective' })
  @IsOptional()
  @IsString()
  effectiveFrom?: string;

  @ApiPropertyOptional({ description: 'When the answer expires' })
  @IsOptional()
  @IsString()
  effectiveUntil?: string;

  @ApiPropertyOptional({
    description: 'Tags for this answer',
    example: ['pets', 'fee', 'policy'],
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  tags?: string[];

  @ApiPropertyOptional({
    description: 'Source of the answer',
    example: 'Property Manager',
  })
  @IsString()
  @IsOptional()
  source?: string;

  @ApiPropertyOptional({
    description: 'Source URL for verification',
    example: 'https://example.com/pet-policy',
  })
  @IsString()
  @IsOptional()
  sourceUrl?: string;

  @ApiPropertyOptional({ description: 'Last verification date' })
  @IsOptional()
  @IsString()
  lastVerified?: string;

  @ApiPropertyOptional({
    description: 'Language code',
    example: 'en',
    default: 'en',
  })
  @IsString()
  @IsOptional()
  language?: string;

  @ApiPropertyOptional({ description: 'Translations in other languages' })
  @IsObject()
  @IsOptional()
  translations?: Record<string, string>;

  @ApiPropertyOptional({
    description: 'AI categorization confidence score (0-1)',
    minimum: 0,
    maximum: 1,
  })
  @IsNumber()
  @Min(0)
  @Max(1)
  @IsOptional()
  categorizationConfidence?: number;
}

export class CreateFactDto {
  @ApiProperty({
    description: 'Fact title',
    example: 'Pet Policy for Austin Properties',
  })
  @IsString()
  title: string;

  @ApiPropertyOptional({
    description: 'Priority level of the fact',
    enum: ['low', 'medium', 'high', 'critical'],
    example: 'medium',
  })
  @IsString()
  @IsOptional()
  priority?: string;

  @ApiPropertyOptional({
    description: 'Status of the fact',
    enum: ['draft', 'active', 'inactive', 'archived'],
    example: 'active',
  })
  @IsString()
  @IsOptional()
  status?: string;

  @ApiPropertyOptional({
    description: 'Whether the fact is active',
    default: true,
  })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @ApiPropertyOptional({
    description: 'Category IDs for the fact',
    example: ['1', '2'],
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  categories?: string[];

  @ApiPropertyOptional({
    description: 'Array of answers for this fact',
    type: [CreateFactAnswerDto],
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateFactAnswerDto)
  @IsOptional()
  answers?: CreateFactAnswerDto[];

  @ApiPropertyOptional({
    description: 'Tags for better searchability',
    example: ['pets', 'fee', 'policy'],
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
    description: 'Source of the fact',
    example: 'Property Manager',
  })
  @IsString()
  @IsOptional()
  source?: string;

  @ApiPropertyOptional({
    description: 'Source URL for verification',
    example: 'https://example.com/pet-policy',
  })
  @IsString()
  @IsOptional()
  sourceUrl?: string;

  @ApiPropertyOptional({ description: 'Expiration date of the fact' })
  @IsOptional()
  @IsString()
  expirationDate?: string;

  @ApiPropertyOptional({
    description: 'Whether this fact overrides parent-level facts',
    default: false,
  })
  @IsBoolean()
  @IsOptional()
  overridesParent?: boolean;

  @ApiPropertyOptional({
    description: 'Parent fact ID if this is an override',
    example: '1',
  })
  @IsString()
  @IsOptional()
  parentFactId?: string;

  @ApiPropertyOptional({
    description: 'Language code',
    example: 'en',
    default: 'en',
  })
  @IsString()
  @IsOptional()
  language?: string;

  @ApiPropertyOptional({ description: 'Translations in other languages' })
  @IsObject()
  @IsOptional()
  translations?: Record<string, string>;

  @ApiPropertyOptional({
    description: 'AI categorization confidence score (0-1)',
    minimum: 0,
    maximum: 1,
  })
  @IsNumber()
  @Min(0)
  @Max(1)
  @IsOptional()
  categorizationConfidence?: number;

  @ApiPropertyOptional({
    description: 'Notes or comments about the fact',
    example: 'This fact was updated based on new property management feedback',
  })
  @IsString()
  @IsOptional()
  notes?: string;
}
