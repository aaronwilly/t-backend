import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsEmail,
  IsOptional,
  IsBoolean,
  IsNumber,
} from 'class-validator';

export class CreateAdditionalGuestDto {
  @ApiProperty({ description: 'Guest first name' })
  @IsString()
  name: string;

  @ApiProperty({ description: 'Guest last name' })
  @IsString()
  sur_name: string;

  @ApiPropertyOptional({ description: 'Guest email address' })
  @IsOptional()
  email?: string;

  @ApiPropertyOptional({ description: 'Guest phone number' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({
    description: 'Whether this is the primary guest',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  is_primary_guest?: boolean;

  @ApiPropertyOptional({
    description: 'Whether this guest is the remote lessee',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  is_remote_leased_by?: boolean;
}

export class UpdateAdditionalGuestDto {
  @ApiPropertyOptional({ description: 'Guest first name' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ description: 'Guest last name' })
  @IsOptional()
  @IsString()
  sur_name?: string;

  @ApiPropertyOptional({ description: 'Guest email address' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ description: 'Guest phone number' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ description: 'Whether this is the primary guest' })
  @IsOptional()
  @IsBoolean()
  is_primary_guest?: boolean;

  @ApiPropertyOptional({
    description: 'Whether this guest is the remote lessee',
  })
  @IsOptional()
  @IsBoolean()
  is_remote_leased_by?: boolean;
}

export class AdditionalGuestResponseDto {
  @ApiProperty({ description: 'Guest ID' })
  id: number;

  @ApiProperty({ description: 'Reservation ID' })
  reservation_id: string;

  @ApiProperty({ description: 'Guest first name' })
  name: string;

  @ApiProperty({ description: 'Guest last name' })
  sur_name: string;

  @ApiPropertyOptional({ description: 'Guest email address' })
  email?: string;

  @ApiPropertyOptional({ description: 'Guest phone number' })
  phone?: string;

  @ApiProperty({ description: 'Whether this is the primary guest' })
  is_primary_guest: boolean;

  @ApiProperty({ description: 'Whether this guest is the remote lessee' })
  is_remote_leased_by: boolean;
}
