import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsDateString,
  IsNumber,
  IsOptional,
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsIn,
  IsArray,
} from 'class-validator';

export class CreateReservationDto {
  @ApiPropertyOptional({
    description:
      'API Key ID for Rentals United credentials (required for regular reservations)',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsString()
  apiKeyId?: string;

  @ApiPropertyOptional({
    description: 'Property ID from Rentals United (for regular reservations)',
  })
  @IsOptional()
  @IsString()
  propertyId?: string;

  @ApiPropertyOptional({ description: 'reservation ID for blocks BLK1NJK12' })
  @IsOptional()
  @IsString()
  reservationId?: string;

  @ApiPropertyOptional({ description: 'Multiunit ID for the property' })
  @IsOptional()
  @IsString()
  multiUnitId?: string;

  @ApiPropertyOptional({
    description: 'Array of subunit IDs for block reservations',
    type: [String],
    example: ['NH201P', 'NH203A'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  subUnitIds?: string[];

  @ApiProperty({ description: 'Check-in date (YYYY-MM-DD format)' })
  @IsDateString()
  @IsNotEmpty()
  dateFrom: string;

  @ApiProperty({ description: 'Check-out date (YYYY-MM-DD format)' })
  @IsDateString()
  @IsNotEmpty()
  dateTo: string;

  @ApiProperty({ description: 'Number of guests' })
  @IsNumber()
  numberOfGuests: number;

  @ApiProperty({
    description:
      'Client price - REQUIRED for regular reservations (isBlock: false), optional for block reservations (isBlock: true)',
    example: 150.0,
  })
  @IsNumber()
  clientPrice: number;

  @ApiPropertyOptional({ description: 'Amount already paid' })
  @IsOptional()
  @IsNumber()
  alreadyPaid?: number;

  @ApiProperty({ description: 'Guest first name' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ description: 'Guest last name' })
  @IsString()
  @IsNotEmpty()
  surname: string;

  @ApiProperty({ description: 'Guest email' })
  @IsString()
  @IsNotEmpty()
  email: string;

  @ApiPropertyOptional({ description: 'Guest phone number' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ description: 'Guest address' })
  @IsOptional()
  @IsString()
  address?: string;

  @ApiPropertyOptional({ description: 'Guest zip code' })
  @IsOptional()
  @IsString()
  zipCode?: string;

  @ApiProperty({
    description:
      'Whether this is a block reservation (true) or regular reservation (false)',
    default: false,
  })
  @IsBoolean()
  isBlock: boolean;

  @ApiPropertyOptional({ description: 'Additional comments' })
  @IsOptional()
  @IsString()
  comments?: string;

  @ApiPropertyOptional({ description: 'Additional comments' })
  @IsOptional()
  @IsString()
  linkedBlockIdStart?: string;

  @ApiPropertyOptional({ description: 'Additional comments' })
  @IsOptional()
  @IsString()
  linkedBlockIdEnd?: string;

  @ApiPropertyOptional({
    description:
      'Subtype of block reservation (OWNER_STAY, FUTURE_BLOCK, MAINTENANCE_BLOCK)',
    enum: ['OWNER_STAY', 'FUTURE_BLOCK', 'MAINTENANCE_BLOCK'],
  })
  @IsOptional()
  @IsString()
  @IsIn(['OWNER_STAY', 'FUTURE_BLOCK', 'MAINTENANCE_BLOCK'])
  blockSubtype?: 'OWNER_STAY' | 'FUTURE_BLOCK' | 'MAINTENANCE_BLOCK';

  @ApiPropertyOptional({
    description:
      'High risk flag - prevents check-in requirement overrides (ID, background check, etc.). Can be set manually or by AI.',
    example: false,
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  highRisk?: boolean;
}
