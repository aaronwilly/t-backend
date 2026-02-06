import {
  IsString,
  IsOptional,
  IsDateString,
  IsEnum,
  IsInt,
  Min,
  Max,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';

export enum SnapshotType {
  DAILY = 'daily',
  WEEKLY = 'weekly',
  MONTHLY = 'monthly',
}

export class GetPricingSnapshotsDto {
  @ApiProperty({ description: 'Property ID' })
  @IsString()
  propertyId: string;

  @ApiPropertyOptional({
    description: 'Start date for snapshot range (YYYY-MM-DD)',
    example: '2024-01-01',
  })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional({
    description: 'End date for snapshot range (YYYY-MM-DD)',
    example: '2024-12-31',
  })
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional({
    description: 'Snapshot type filter',
    enum: SnapshotType,
    default: SnapshotType.DAILY,
  })
  @IsOptional()
  @IsEnum(SnapshotType)
  snapshotType?: SnapshotType = SnapshotType.DAILY;

  @ApiPropertyOptional({
    description: 'Page number',
    default: 1,
    minimum: 1,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Type(() => Number)
  page?: number = 1;

  @ApiPropertyOptional({
    description: 'Number of items per page',
    default: 30,
    minimum: 1,
    maximum: 100,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  @Type(() => Number)
  limit?: number = 30;
}

export class CreatePricingSnapshotDto {
  @ApiProperty({ description: 'Property ID' })
  @IsString()
  propertyId: string;

  @ApiPropertyOptional({
    description:
      'Snapshot date (YYYY-MM-DD). Defaults to today if not provided.',
    example: '2024-01-15',
  })
  @IsOptional()
  @IsDateString()
  snapshotDate?: string;

  @ApiPropertyOptional({
    description: 'Snapshot type',
    enum: SnapshotType,
    default: SnapshotType.DAILY,
  })
  @IsOptional()
  @IsEnum(SnapshotType)
  snapshotType?: SnapshotType = SnapshotType.DAILY;

  @ApiPropertyOptional({
    description: 'Additional notes for this snapshot',
  })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class PricingSnapshotResponseDto {
  @ApiProperty({ description: 'Snapshot ID' })
  _id: string;

  @ApiProperty({ description: 'Property ID' })
  propertyId: string;

  @ApiProperty({ description: 'Snapshot date' })
  snapshotDate: Date;

  @ApiProperty({ description: 'Pricing data snapshot' })
  pricingData: Record<string, any>;

  @ApiPropertyOptional({ description: 'Notes' })
  notes?: string;

  @ApiProperty({ description: 'Snapshot type' })
  snapshotType: string;

  @ApiProperty({ description: 'Created at timestamp' })
  createdAt: Date;

  @ApiProperty({ description: 'Updated at timestamp' })
  updatedAt: Date;
}
