import { ApiProperty } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  IsNumber,
  IsDateString,
  IsBoolean,
} from 'class-validator';
import { Transform } from 'class-transformer';

export class UpdateAutoMessagesDto {
  @ApiProperty({
    description: 'Pivot point for timing',
    example: 'checkin',
    required: false,
  })
  @IsOptional()
  @IsString()
  pivot_point?: string;

  @ApiProperty({
    description: 'Time from pivot point (string)',
    example: '2 days before',
    required: false,
  })
  @IsOptional()
  @IsString()
  time_from_pivot?: string;

  @ApiProperty({
    description: 'Time unit',
    example: 'days',
    required: false,
  })
  @IsOptional()
  @IsString()
  time_unit?: string;

  @ApiProperty({
    description: 'Channels',
    example: 'Expedia Hyatus.co',
    required: false,
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => {
    if (value === undefined || value === null) return value;
    const v = String(value).trim();
    return v.length === 0 ? 'all' : v;
  })
  channels?: string;

  @ApiProperty({
    description: 'Message subject',
    example: 'Welcome to your stay',
    required: false,
    maxLength: 255,
  })
  @IsOptional()
  @IsString()
  subject?: string;

  @ApiProperty({
    description: 'Template ID reference',
    required: false,
  })
  @IsOptional()
  @IsNumber()
  @Transform(({ value }) => parseInt(value))
  template_id?: number;

  @ApiProperty({
    description: 'Multiunit IDs (comma-separated)',
    example: '12345,67890',
    required: false,
  })
  @IsOptional()
  @IsString()
  multiunit_id?: string;

  @ApiProperty({
    description: 'Message status',
    example: 'active',
    required: false,
  })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiProperty({
    description: 'Message conditions (JSON object, array, or null)',
    required: false,
    examples: [
      { guest_type: 'new', stay_duration: '>3' },
      [{ value: 10, operator: '>', field_name: 'length_of_stay' }],
      {},
      null,
    ],
  })
  @IsOptional()
  conditions?: any;

  @ApiProperty({
    description: 'Expiration date (ISO string)',
    example: '2024-12-31',
    required: false,
  })
  @IsOptional()
  @IsDateString()
  expiration?: string;

  @ApiProperty({
    description: 'Building name',
    example: 'Downtown Building A',
    required: false,
  })
  @IsOptional()
  @IsString()
  building?: string;

  @ApiProperty({
    description: 'Template name',
    example: 'Welcome Template v2',
    required: false,
  })
  @IsOptional()
  @IsString()
  template_name?: string;

  @ApiProperty({
    description: 'Required status',
    example: 'confirmed',
    required: false,
  })
  @IsOptional()
  @IsString()
  required_status?: string;

  @ApiProperty({
    description: 'Include past pivot time flag',
    example: true,
    required: false,
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }
    if (typeof value === 'boolean') {
      return value;
    }
    const normalized = String(value).toLowerCase();
    if (normalized === 'true' || normalized === '1') {
      return true;
    }
    if (normalized === 'false' || normalized === '0') {
      return false;
    }
    return value;
  })
  @IsBoolean()
  include_past_pivot_time?: boolean;
}
