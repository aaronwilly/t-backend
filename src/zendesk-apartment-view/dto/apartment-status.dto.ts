import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Matches, IsBoolean } from 'class-validator';

export class GetApartmentStatusesDto {
  @ApiPropertyOptional({ type: [String], description: 'Cities to query' })
  @IsString({ each: true })
  cities: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Invalid date format' })
  date?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsString({ each: true })
  showOnly?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsString({ each: true })
  channels?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsString({ each: true })
  buildings?: string[];
}

export class UpdateApartmentAttrDto {
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  apt_attr_ready: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  reservationId: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  apt_codes?: string;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @IsBoolean()
  buzzMode?: boolean;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @IsBoolean()
  checked_in?: boolean;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @IsBoolean()
  early_checkin?: boolean;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @IsBoolean()
  late_checkout?: boolean;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @IsBoolean()
  guest_arrived_summary?: boolean;
}
