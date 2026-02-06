import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsNotEmpty, IsObject } from 'class-validator';

export enum TableName {
  APARTMENT_ATTRIBUTES = 'apartment_attributes',
  MULTIUNIT_ATTRIBUTES = 'multiunit_attributes',
  BUILDINGS = 'buildings',
  LISTINGS = 'listings',
}

export class LogChangeDto {
  @ApiProperty({
    description: 'Name of the table that was updated',
    enum: TableName,
    example: 'apartment_attributes',
  })
  @IsString()
  @IsNotEmpty()
  tableName: TableName;

  @ApiProperty({
    description: 'ID of the record (internal_name, multiunit_id, etc.)',
    example: 'BE101C',
  })
  @IsString()
  @IsNotEmpty()
  recordId: string;

  @ApiProperty({
    description: 'Name of the field/column that was changed',
    example: 'apt_ready',
  })
  @IsString()
  @IsNotEmpty()
  fieldName: string;

  @ApiPropertyOptional({
    description: 'Previous value before the change',
    example: '0',
  })
  @IsOptional()
  oldValue?: any;

  @ApiPropertyOptional({
    description: 'New value after the change',
    example: '1',
  })
  @IsOptional()
  newValue?: any;

  @ApiPropertyOptional({
    description: 'Email or username of the person who made the change',
    example: 'admin@gptguest.com',
  })
  @IsString()
  @IsOptional()
  changedBy?: string;

  @ApiPropertyOptional({
    description: 'Source service or API endpoint',
    example: 'zendesk_listing_service',
  })
  @IsString()
  @IsOptional()
  source?: string;

  @ApiPropertyOptional({
    description: 'Associated reservation ID if applicable',
    example: 'RU123456',
  })
  @IsString()
  @IsOptional()
  reservationId?: string;

  @ApiPropertyOptional({
    description: 'IP address of the user',
    example: '192.168.1.1',
  })
  @IsString()
  @IsOptional()
  ipAddress?: string;

  @ApiPropertyOptional({
    description: 'User agent string',
    example: 'Mozilla/5.0...',
  })
  @IsString()
  @IsOptional()
  userAgent?: string;

  @ApiPropertyOptional({
    description: 'Additional metadata in JSON format',
    example: { reason: 'Guest request', priority: 'high' },
  })
  @IsObject()
  @IsOptional()
  metadata?: Record<string, any>;
}

export class BulkLogChangeDto {
  @ApiProperty({
    description: 'Table name',
    enum: TableName,
  })
  @IsString()
  @IsNotEmpty()
  tableName: TableName;

  @ApiProperty({
    description: 'Record ID',
    example: 'BE101C',
  })
  @IsString()
  @IsNotEmpty()
  recordId: string;

  @ApiProperty({
    description: 'Array of field changes',
    type: 'array',
    items: {
      type: 'object',
      properties: {
        fieldName: { type: 'string' },
        oldValue: { type: 'string' },
        newValue: { type: 'string' },
      },
    },
  })
  changes: Array<{
    fieldName: string;
    oldValue: any;
    newValue: any;
  }>;

  @ApiPropertyOptional({
    description: 'Who made the change',
  })
  @IsString()
  @IsOptional()
  changedBy?: string;

  @ApiPropertyOptional({
    description: 'Source service',
  })
  @IsString()
  @IsOptional()
  source?: string;

  @ApiPropertyOptional({
    description: 'Reservation ID',
  })
  @IsString()
  @IsOptional()
  reservationId?: string;

  @ApiPropertyOptional({
    description: 'Additional metadata',
  })
  @IsObject()
  @IsOptional()
  metadata?: Record<string, any>;
}
