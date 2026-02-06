// src/alerts/dto/alerts.dto.ts

import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';
import { AlertType } from '../schemas/alert.schema';
import { Transform, Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

export const WeekDays = [
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
  'Sun',
] as const;

type WeekDay = (typeof WeekDays)[number];

const HH_MM_00_30 = /^([01]\d|2[0-3]):([03]0)$/; // 00-23 : 00|30
const HH_MM_UTC = /^([01]\d|2[0-3]):([03]0)\s+UTC$/; // 00-23 : 00|30 UTC

export class CreateAlertDto {
  @IsEnum(AlertType)
  alertType: AlertType;

  /** 'Daily' | 'Weekly' | 'Custom' */
  @IsString()
  frequency: string;

  @IsArray()
  @ArrayNotEmpty()
  properties: string[];

  @IsNumber()
  range: number;

  @IsNumber()
  @IsOptional()
  threshold: number;

  /** IANA TZ name e.g. "Asia/Karachi" */
  @IsString()
  timeZoneOffset: string;

  /** 24-h local time, minutes 00/30 only */
  @Matches(HH_MM_00_30, {
    message: 'hour24localTime must be HH:mm with minutes 00 or 30',
  })
  hour24localTime: string;

  /** 24-h UTC string, minutes 00/30 only, with "UTC" suffix */
  @Matches(HH_MM_UTC, {
    message: 'hour24UTC must be HH:mm UTC with minutes 00 or 30',
  })
  hour24UTC: string;

  /** Custom schedule only */
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsEnum(WeekDays, { each: true })
  daysOfWeek?: WeekDay[];

  @IsBoolean()
  @IsOptional()
  isActive?: boolean = true;
}

export class UpdateAlertDto {
  @IsOptional() @IsEnum(AlertType) alertType?: AlertType;
  @IsOptional() @IsString() frequency?: string;
  @IsOptional() @IsArray() properties?: string[];
  @IsOptional() @IsNumber() threshold?: number;
  @IsOptional() @IsNumber() range?: number;
  @IsOptional() @IsString() timeZoneOffset?: string;
  @IsOptional() @Matches(HH_MM_00_30) hour24localTime?: string;
  @IsOptional() @Matches(HH_MM_UTC) hour24UTC?: string;
  @IsOptional()
  @IsArray()
  @IsEnum(WeekDays, { each: true })
  daysOfWeek?: WeekDay[];
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class ResolveAlertLogDto {
  @IsString() @IsOptional() note?: string;
}

export class FindAllAlertsDto {
  @ApiProperty()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? 0 : Math.max(0, num);
  })
  pageIndex?: number = 0;

  @ApiProperty()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? 10 : Math.min(100, Math.max(1, num));
  })
  pageSize?: number = 10;

  @ApiProperty()
  @IsOptional()
  @IsString()
  search?: string;
}

export class FindAllLogsDto {
  @ApiProperty()
  @IsOptional()
  @IsString()
  filter?: string;

  @ApiProperty()
  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? [value] : value))
  @IsArray()
  @IsString({ each: true })
  @ApiProperty({
    description: 'Filter by types',
    required: false,
    isArray: true,
    type: String,
  })
  alertType?: string[];

  @ApiProperty()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? 0 : Math.max(0, num);
  })
  pageIndex?: number = 0;

  @ApiProperty()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Transform(({ value }) => {
    const num = Number(value);
    return isNaN(num) ? 10 : Math.min(100, Math.max(1, num));
  })
  pageSize?: number = 50;
}
