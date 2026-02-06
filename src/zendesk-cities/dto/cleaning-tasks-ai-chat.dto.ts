import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsArray, IsOptional, IsEnum } from 'class-validator';

export class CleaningTasksAiChatDto {
  @ApiProperty({
    description: 'Array of multi-unit external listing IDs',
    example: ['NH301P', 'NH302P'],
    type: [String],
  })
  @IsArray()
  @IsString({ each: true })
  multiUnitIds: string[];

  @ApiProperty({
    description: 'Start date for task search (YYYY-MM-DD)',
    example: '2024-01-01',
  })
  @IsString()
  start: string;

  @ApiProperty({
    description: 'End date for task search (YYYY-MM-DD)',
    example: '2024-01-31',
  })
  @IsString()
  end: string;

  @ApiProperty({
    description: 'Enable reasoning model for better assignment logic',
    example: false,
    required: false,
  })
  @IsOptional()
  enableReasoning?: boolean;

  @ApiProperty({
    description: 'Reasoning effort level for the AI model',
    example: 'medium',
    enum: ['low', 'medium', 'high'],
    required: false,
  })
  @IsOptional()
  @IsEnum(['low', 'medium', 'high'])
  reasoningEffort?: 'low' | 'medium' | 'high';

  @ApiProperty({
    description: 'If true, returns only the raw data (no AI suggestion)',
    example: false,
    required: false,
  })
  @IsOptional()
  rawDataOnly?: boolean;
}

export class CleaningTasksSummaryDto {
  @ApiProperty({
    description: 'Array of multi-unit external listing IDs',
    example: ['NH301P', 'NH302P'],
    type: [String],
  })
  @IsArray()
  @IsString({ each: true })
  multiUnitIds: string[];

  @ApiProperty({
    description: 'Start date for task search (YYYY-MM-DD)',
    example: '2024-01-01',
  })
  @IsString()
  start: string;

  @ApiProperty({
    description: 'End date for task search (YYYY-MM-DD)',
    example: '2024-01-31',
  })
  @IsString()
  end: string;
}
