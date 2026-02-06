import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  InstructionType,
  InstructionPriority,
  InstructionStatus,
  InstructionScope,
} from '../entities/ai-instruction.entity';

export class AiInstructionResponseDto {
  @ApiProperty({
    description: 'Unique identifier for the AI instruction',
    example: 1,
  })
  id: number;

  @ApiProperty({
    description: 'Title/name of the AI instruction',
    example: 'High-Priority Cleaner Assignment for Large Units',
  })
  title: string;

  @ApiProperty({
    description: 'AI instruction content',
    example:
      'For units with 3+ bedrooms, prioritize cleaners with >90% completion rate and assign maximum 2 units per day to ensure quality.',
  })
  instruction: string;

  @ApiProperty({
    description: 'Type/category of the AI instruction',
    enum: InstructionType,
    example: InstructionType.ASSIGNMENT_LOGIC,
  })
  type: InstructionType;

  @ApiProperty({
    description: 'Priority level of the instruction',
    enum: InstructionPriority,
    example: InstructionPriority.HIGH,
  })
  priority: InstructionPriority;

  @ApiProperty({
    description: 'Status of the instruction',
    enum: InstructionStatus,
    example: InstructionStatus.ACTIVE,
  })
  status: InstructionStatus;

  @ApiProperty({
    description: 'Scope of application for the instruction',
    enum: InstructionScope,
    example: InstructionScope.CITY_SPECIFIC,
  })
  scope: InstructionScope;

  @ApiPropertyOptional({
    description: 'Specific city if scope is city_specific',
    example: 'New York',
  })
  city?: string;

  @ApiPropertyOptional({
    description: 'Conditions when this instruction should be applied',
    example:
      'Apply only during peak season (June-August) or when availability < 80%',
  })
  conditions?: string;

  @ApiPropertyOptional({
    description: 'Additional metadata for the instruction',
    example: {
      min_bedrooms: 3,
      max_units_per_cleaner: 2,
      required_completion_rate: 0.9,
    },
  })
  metadata?: Record<string, any>;

  @ApiProperty({
    description: 'User who created this instruction',
    example: 'john.doe@company.com',
  })
  created_by: string;

  @ApiPropertyOptional({
    description: 'User who last updated this instruction',
    example: 'jane.smith@company.com',
  })
  updated_by?: string;

  @ApiPropertyOptional({
    description: 'Additional notes about the instruction',
    example: 'Created based on quality feedback from Q4 2023',
  })
  notes?: string;

  @ApiProperty({
    description: 'Timestamp when the instruction was created',
    example: '2024-01-15T10:30:00.000Z',
  })
  created_at: Date;

  @ApiProperty({
    description: 'Timestamp when the instruction was last updated',
    example: '2024-01-15T14:45:00.000Z',
  })
  updated_at: Date;
}
