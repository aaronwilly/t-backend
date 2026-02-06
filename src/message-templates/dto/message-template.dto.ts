import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, IsNumber, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';

export class MessageTemplateDto {
  @ApiProperty({ description: 'Unique identifier for the message template' })
  id: number;

  @ApiProperty({ description: 'Template name', example: 'Welcome Message' })
  template_name: string;

  @ApiProperty({
    description: 'Message subject',
    example: 'Welcome to your stay',
  })
  subject: string;

  @ApiProperty({
    description: 'Message content',
    example: 'Thank you for choosing us...',
  })
  message: string;

  @ApiProperty({ description: 'Whether to send as SMS', example: 1 })
  send_as_sms: number;

  @ApiProperty({ description: 'Message category', example: 'welcome' })
  message_category: string;

  @ApiProperty({ description: 'Message type', example: 'automated' })
  message_type: string;

  @ApiProperty({ description: 'Email override flag', example: false })
  email_override: boolean;

  @ApiProperty({
    description: 'List of multi-unit IDs (comma-separated or JSON array)',
    example: '4020814,4020815',
    required: false,
  })
  multiunit_ids?: string;

  @ApiProperty({
    description: 'Creation timestamp',
    example: '2025-01-15T10:30:00.000Z',
  })
  createdAt: string;

  @ApiProperty({
    description: 'Last update timestamp',
    example: '2025-01-15T14:45:00.000Z',
  })
  updatedAt: string;
}

export class GetMessageTemplatesQueryDto {
  @ApiProperty({
    description: 'Page number for pagination',
    example: 1,
    required: false,
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  page?: number = 1;

  @ApiProperty({
    description: 'Number of items per page',
    example: 10,
    required: false,
    minimum: 1,
    maximum: 100,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number = 10;

  @ApiProperty({
    description: 'Filter by template name',
    example: 'Welcome Template',
    required: false,
  })
  @IsOptional()
  @IsString()
  template_name?: string;

  @ApiProperty({
    description: 'Filter by subject',
    example: 'Welcome',
    required: false,
  })
  @IsOptional()
  @IsString()
  subject?: string;

  @ApiProperty({
    description: 'Filter by message type',
    example: 'automated',
    required: false,
  })
  @IsOptional()
  @IsString()
  message_type?: string;

  @ApiProperty({
    description: 'Search term for template name, subject, or message content',
    example: 'welcome',
    required: false,
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiProperty({
    description: 'Sort field',
    example: 'id',
    required: false,
    enum: [
      'id',
      'template_name',
      'subject',
      'message_type',
      'createdAt',
      'updatedAt',
    ],
  })
  @IsOptional()
  @IsString()
  sort_by?: string = 'id';

  @ApiProperty({
    description: 'Sort order',
    example: 'ASC',
    required: false,
    enum: ['ASC', 'DESC'],
  })
  @IsOptional()
  @IsString()
  sort_order?: 'ASC' | 'DESC' = 'ASC';

  @ApiProperty({
    description: 'Filter by buildings (comma-separated building names)',
    example: 'The Noble,The Eddy',
    required: false,
  })
  @IsOptional()
  @IsString()
  buildings?: string;

  @ApiProperty({
    description: 'Filter by multiunit IDs (comma-separated)',
    example: '4020814,4020815',
    required: false,
  })
  @IsOptional()
  @IsString()
  multiunits?: string;
}

export class GetMessageTemplatesResponseDto {
  @ApiProperty({
    description: 'Array of message templates',
    type: [MessageTemplateDto],
  })
  data: MessageTemplateDto[];

  @ApiProperty({ description: 'Pagination information' })
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
}
