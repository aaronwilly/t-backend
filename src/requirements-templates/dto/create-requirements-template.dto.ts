import {
  IsString,
  IsOptional,
  IsEnum,
  IsBoolean,
  IsArray,
  ValidateNested,
  IsNotEmpty,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';
import { TaskCategory } from '../../tasks/entities/task.entity';
import { RequirementItemType } from '../entities/requirement-item.entity';

export class CreateRequirementItemDto {
  @ApiProperty({
    description: 'Type of requirement item',
    enum: RequirementItemType,
  })
  @IsEnum(RequirementItemType)
  type: RequirementItemType;

  @ApiProperty({ description: 'Item label/title' })
  @IsString()
  @IsNotEmpty()
  label: string;

  @ApiProperty({ description: 'Item description', required: false })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({
    description: 'Whether this item is required for completion',
    default: false,
  })
  @IsBoolean()
  @IsOptional()
  required?: boolean;

  @ApiProperty({ description: 'Display order of this item within the section' })
  @IsOptional()
  order_index?: number;

  @ApiProperty({
    description: 'Placeholder text for text inputs',
    required: false,
  })
  @IsString()
  @IsOptional()
  placeholder?: string;

  @ApiProperty({
    description: 'Minimum value for count/rating items',
    required: false,
  })
  @IsOptional()
  min_value?: number;

  @ApiProperty({
    description: 'Maximum value for count/rating items',
    required: false,
  })
  @IsOptional()
  max_value?: number;

  @ApiProperty({ description: 'Additional options as JSON', required: false })
  @IsOptional()
  options?: any;
}

export class CreateRequirementSectionDto {
  @ApiProperty({ description: 'Section name' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ description: 'Section description', required: false })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({ description: 'Display order of this section' })
  @IsOptional()
  order_index?: number;

  @ApiProperty({
    description: 'Requirement items in this section',
    type: [CreateRequirementItemDto],
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateRequirementItemDto)
  items: CreateRequirementItemDto[];
}

export class CreateRequirementsTemplateDto {
  @ApiProperty({ description: 'Template name' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ description: 'Template description', required: false })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({
    description: 'Template category',
    enum: TaskCategory,
  })
  @IsEnum(TaskCategory)
  category: TaskCategory;

  @ApiProperty({ description: 'Template subcategory', required: false })
  @IsString()
  @IsOptional()
  subcategory?: string;

  @ApiProperty({ description: 'Whether template is active', default: true })
  @IsBoolean()
  @IsOptional()
  is_active?: boolean;

  @ApiProperty({
    description: 'Template sections with requirement items',
    type: [CreateRequirementSectionDto],
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateRequirementSectionDto)
  sections: CreateRequirementSectionDto[];
}
