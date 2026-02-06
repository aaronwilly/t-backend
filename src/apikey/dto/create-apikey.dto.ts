import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsString } from 'class-validator';
/**
 * Hostaway DTO
 */
export class CreateApikeyDto {
  @ApiProperty({
    description: 'Api key name',
    example: 'hostaway',
    required: true,
  })
  @IsString()
  name: string;

  // ------------- Hostaway specific fields -------------
  @ApiPropertyOptional({
    description: 'Account ID',
    example: 25623423,
    required: true,
  })
  @IsOptional()
  @IsNumber()
  hostawayAccountId: number;

  @ApiPropertyOptional({
    description: 'API key string',
    example: 'F8DSF798WDFWE88SDFSDz',
    required: true,
  })
  @IsOptional()
  @IsString()
  hostawayApiKey: string;
  // ------------- Hostaway specific fields ends -------------

  // ------------- Rentals United specific fields -------------

  @ApiPropertyOptional({
    description: 'Login email address',
    example: 'login@example.com',
    required: true,
  })
  @IsOptional()
  @IsString()
  rentalsUnitedUsername: string;

  @ApiPropertyOptional({
    description: 'Account password',
    example: 'MyP@ssW0rd',
    required: true,
  })
  @IsOptional()
  @IsString()
  rentalsUnitedPassword: string;

  // ------------- Rentals United specific fields ends -------------

  // ------------- Guesty specific fields -------------
  @ApiPropertyOptional({
    description: 'API key string',
    example: 'F8DSF798WDFWE88SDFSDz',
    required: true,
  })
  @IsOptional()
  @IsString()
  guestyApiKey: string;
  // ------------- Guesty specific fields ends -------------
}
