import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsEnum, IsString, IsInt, Min, Max } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import {
  InstructionType,
  InstructionPriority,
  InstructionStatus,
  InstructionScope,
} from '../entities/ai-instruction.entity';

export class AiInstructionQueryDto {
  @ApiPropertyOptional({
    description: 'Filter by instruction type',
    enum: InstructionType,
    example: InstructionType.ASSIGNMENT_LOGIC,
  })
  @IsOptional()
  @IsEnum(InstructionType)
  type?: InstructionType;

  @ApiPropertyOptional({
    description: 'Filter by priority level',
    enum: InstructionPriority,
    example: InstructionPriority.HIGH,
  })
  @IsOptional()
  @IsEnum(InstructionPriority)
  priority?: InstructionPriority;

  @ApiPropertyOptional({
    description: 'Filter by status',
    enum: InstructionStatus,
    example: InstructionStatus.ACTIVE,
  })
  @IsOptional()
  @IsEnum(InstructionStatus)
  status?: InstructionStatus;

  @ApiPropertyOptional({
    description: 'Filter by scope',
    enum: InstructionScope,
    example: InstructionScope.CITY_SPECIFIC,
  })
  @IsOptional()
  @IsEnum(InstructionScope)
  scope?: InstructionScope;

  @ApiPropertyOptional({
    description: 'Filter by city',
    example: 'New York',
  })
  @IsOptional()
  @IsString()
  city?: string;

  @ApiPropertyOptional({
    description: 'Search in title and instruction content',
    example: 'priority cleaner',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: 'Filter by creator',
    example: 'john.doe@company.com',
  })
  @IsOptional()
  @IsString()
  created_by?: string;

  @ApiPropertyOptional({
    description: 'Page number for pagination',
    example: 1,
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    description: 'Number of items per page',
    example: 10,
    minimum: 1,
    maximum: 100,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 10;

  @ApiPropertyOptional({
    description: 'Sort field',
    example: 'created_at',
    enum: ['created_at', 'updated_at', 'title', 'priority', 'type', 'status'],
  })
  @IsOptional()
  @IsString()
  sortBy?: string = 'created_at';

  @ApiPropertyOptional({
    description: 'Sort order',
    example: 'DESC',
    enum: ['ASC', 'DESC'],
  })
  @IsOptional()
  @Transform(({ value }) => value?.toUpperCase())
  @IsEnum(['ASC', 'DESC'])
  sortOrder?: 'ASC' | 'DESC' = 'DESC';
}
