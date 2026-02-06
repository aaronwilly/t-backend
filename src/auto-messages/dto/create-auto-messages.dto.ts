import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsNumber,
  IsOptional,
  IsDateString,
  IsBoolean,
} from 'class-validator';
import { Transform } from 'class-transformer';

export class CreateAutoMessagesDto {
  @ApiProperty({
    description: 'Pivot point for timing',
    example: 'checkin',
  })
  @IsString()
  pivot_point: string;

  @ApiProperty({
    description: 'Time from pivot point (string)',
    example: '2 days before',
  })
  @IsString()
  time_from_pivot: string;

  @ApiProperty({
    description: 'Time unit',
    example: 'days',
  })
  @IsString()
  time_unit: string;

  @ApiProperty({
    description: 'Channels',
    example: 'Expedia Hyatus.co',
    default: 'all',
    required: false,
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => {
    if (value === undefined || value === null) return 'all';
    const v = String(value).trim();
    return v.length === 0 ? 'all' : v;
  })
  channels: string = 'all';

  @ApiProperty({
    description: 'Message subject',
    example: 'Welcome to your stay',
    maxLength: 255,
  })
  @IsString()
  subject: string;

  @ApiProperty({
    description: 'Template ID reference',
  })
  @IsNumber()
  @Transform(({ value }) => parseInt(value))
  template_id: number;

  @ApiProperty({
    description: 'Multiunit IDs (comma-separated)',
    example: '12345,67890',
  })
  @IsString()
  multiunit_id: string;

  @ApiProperty({
    description: 'Message status',
    example: 'active',
  })
  @IsString()
  status: string;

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
    description: 'Expiration date (ISO string, optional)',
    example: '2024-12-31',
    required: false,
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === '' || value === null || value === undefined) return null;
    return value;
  })
  @IsDateString({}, { message: 'expiration must be a valid ISO date string' })
  expiration?: string | null;

  @ApiProperty({
    description: 'Building name',
    example: 'Downtown Building A',
  })
  @IsString()
  building: string;

  @ApiProperty({
    description: 'Template name',
    example: 'Welcome Template v2',
  })
  @IsString()
  template_name: string;

  @ApiProperty({
    description: 'Required status',
    example: 'confirmed',
  })
  @IsString()
  required_status: string;

  @ApiProperty({
    description: 'Include past pivot time flag',
    example: false,
    required: false,
    default: false,
  })
  @Transform(({ value }) => {
    if (value === undefined || value === null || value === '') {
      return false;
    }
    if (typeof value === 'boolean') {
      return value;
    }
    const normalized = String(value).toLowerCase();
    return normalized === 'true' || normalized === '1';
  })
  @IsOptional()
  @IsBoolean()
  include_past_pivot_time?: boolean = false;
}
