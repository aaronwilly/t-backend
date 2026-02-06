import { IsString, IsOptional, IsNotEmpty } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateZendeskCityDto {
  @ApiProperty({ description: 'City name', example: 'New York' })
  @IsString()
  @IsNotEmpty()
  city: string;

  @ApiPropertyOptional({ description: 'Slack channel', example: '#new-york' })
  @IsOptional()
  @IsString()
  slack_channel?: string;

  @ApiPropertyOptional({
    description: 'Slack parcel pending channel',
    example: '#ny-parcels',
  })
  @IsOptional()
  @IsString()
  slack_parcel_pending?: string;

  @ApiPropertyOptional({ description: 'City abbreviation', example: 'NYC' })
  @IsOptional()
  @IsString()
  abbreviation?: string;

  @ApiPropertyOptional({ description: 'Country', example: 'USA' })
  @IsOptional()
  @IsString()
  country?: string;

  @ApiPropertyOptional({ description: 'City facts and information' })
  @IsOptional()
  @IsString()
  city_facts?: string;

  @ApiPropertyOptional({ description: 'Timezone', example: 'America/New_York' })
  @IsOptional()
  @IsString()
  timezone?: string;

  @ApiPropertyOptional({ description: 'State', example: 'New York' })
  @IsOptional()
  @IsString()
  state?: string;

  @ApiPropertyOptional({
    description: 'Cleaner instructions for the city',
    example: 'Clean all common areas daily. Check for maintenance issues.',
  })
  @IsOptional()
  @IsString()
  cleaner_instructions?: string;

  @ApiPropertyOptional({
    description: 'Array of user IDs as comma-separated string',
    example: '123,456,789',
  })
  @IsOptional()
  @IsString()
  cleaner_breezeaway_ids?: string;
}
