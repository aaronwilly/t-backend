import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  MaxLength,
  IsEnum,
  IsOptional,
  IsObject,
} from 'class-validator';
import {
  InstructionType,
  InstructionPriority,
  InstructionStatus,
  InstructionScope,
} from '../entities/ai-instruction.entity';

export class CreateAiInstructionDto {
  @ApiProperty({
    description: 'Title/name of the AI instruction',
    example: 'High-Priority Cleaner Assignment for Large Units',
    maxLength: 100,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100, { message: 'Title cannot exceed 100 characters' })
  title: string;

  @ApiProperty({
    description:
      'Detailed AI instruction content for cleaning task assignments',
    example:
      'For units with 3+ bedrooms, prioritize cleaners with >90% completion rate and assign maximum 2 units per day to ensure quality.',
    maxLength: 2000,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1600000, {
    message: 'Instruction cannot exceed 1600000 characters',
  })
  instruction: string;

  @ApiProperty({
    description: 'Type/category of the AI instruction',
    enum: InstructionType,
    example: InstructionType.ASSIGNMENT_LOGIC,
  })
  @IsEnum(InstructionType)
  type: InstructionType;

  @ApiPropertyOptional({
    description: 'Priority level of the instruction',
    enum: InstructionPriority,
    default: InstructionPriority.MEDIUM,
    example: InstructionPriority.HIGH,
  })
  @IsOptional()
  @IsEnum(InstructionPriority)
  priority?: InstructionPriority;

  @ApiPropertyOptional({
    description: 'Status of the instruction',
    enum: InstructionStatus,
    default: InstructionStatus.ACTIVE,
    example: InstructionStatus.ACTIVE,
  })
  @IsOptional()
  @IsEnum(InstructionStatus)
  status?: InstructionStatus;

  @ApiPropertyOptional({
    description: 'Scope of application for the instruction',
    enum: InstructionScope,
    default: InstructionScope.GLOBAL,
    example: InstructionScope.CITY_SPECIFIC,
  })
  @IsOptional()
  @IsEnum(InstructionScope)
  scope?: InstructionScope;

  @ApiPropertyOptional({
    description: 'Specific city if scope is city_specific',
    example: 'New York',
    maxLength: 45,
  })
  @IsOptional()
  @IsString()
  @MaxLength(45)
  city?: string;

  @ApiPropertyOptional({
    description: 'Conditions when this instruction should be applied',
    example:
      'Apply only during peak season (June-August) or when availability < 80%',
    maxLength: 1000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  conditions?: string;

  @ApiPropertyOptional({
    description: 'Additional metadata for the instruction',
    example: {
      min_bedrooms: 3,
      max_units_per_cleaner: 2,
      required_completion_rate: 0.9,
    },
  })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, any>;

  @ApiProperty({
    description: 'User who created this instruction',
    example: 'john.doe@company.com',
    maxLength: 100,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  created_by: string;

  @ApiPropertyOptional({
    description: 'Additional notes about the instruction',
    example: 'Created based on quality feedback from Q4 2023',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @ApiPropertyOptional({
    description: 'User who updated this instruction',
    example: 'john.doe@company.com',
    maxLength: 100,
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  updated_by?: string;
}
