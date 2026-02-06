import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, IsNumber, IsEnum, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { ClaimStatus } from '../entities/guest-claim.entity';

export class QueryGuestClaimsDto {
  @ApiProperty({ description: 'Page number', required: false, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  page?: number = 1;

  @ApiProperty({
    description: 'Number of items per page',
    required: false,
    default: 10,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  limit?: number = 10;

  @ApiProperty({
    description: 'Search term for reservation ID or reason',
    required: false,
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiProperty({
    description: 'Filter by status',
    enum: ClaimStatus,
    required: false,
  })
  @IsOptional()
  @IsEnum(ClaimStatus)
  status?: ClaimStatus;

  @ApiProperty({ description: 'Filter by reservation ID', required: false })
  @IsOptional()
  @IsString()
  reservation_id?: string;

  @ApiProperty({
    description: 'Sort field',
    required: false,
    default: 'created_date',
  })
  @IsOptional()
  @IsString()
  sort_by?: string = 'created_date';

  @ApiProperty({ description: 'Sort order', required: false, default: 'DESC' })
  @IsOptional()
  @IsString()
  sort_order?: 'ASC' | 'DESC' = 'DESC';

  @ApiProperty({ description: 'Minimum amount filter', required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  amount_min?: number;

  @ApiProperty({ description: 'Maximum amount filter', required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  amount_max?: number;

  @ApiProperty({ description: 'Expected date from', required: false })
  @IsOptional()
  @IsString()
  date_from?: string;

  @ApiProperty({ description: 'Expected date to', required: false })
  @IsOptional()
  @IsString()
  date_to?: string;
}
