import { ApiProperty } from '@nestjs/swagger';

export class BreezewayUserDto {
  @ApiProperty({ description: 'Breezeway user ID' })
  id: number;

  @ApiProperty({ description: 'User first name' })
  first_name: string;

  @ApiProperty({ description: 'User last name' })
  last_name: string;

  @ApiProperty({ description: 'User email' })
  email: string;

  @ApiProperty({ description: 'User phone number', required: false })
  phone?: string;

  @ApiProperty({ description: 'User role' })
  role: string;

  @ApiProperty({ description: 'User status' })
  status: string;
}

export class BreezewayCompanyDto {
  @ApiProperty({ description: 'Breezeway company ID' })
  id: number;

  @ApiProperty({ description: 'Company name' })
  name: string;

  @ApiProperty({ description: 'Company status' })
  status: string;
}

export class BreezewayPropertyDto {
  @ApiProperty({ description: 'Breezeway property ID' })
  id: number;

  @ApiProperty({ description: 'Property name' })
  name: string;

  @ApiProperty({ description: 'Property address' })
  address: string;

  @ApiProperty({ description: 'Property status' })
  status: string;
}

export class CityDto {
  @ApiProperty({ description: 'City ID' })
  idcities: number;

  @ApiProperty({ description: 'City name' })
  city: string;

  @ApiProperty({ description: 'Slack channel' })
  slack_channel: string;

  @ApiProperty({ description: 'Slack parcel pending channel' })
  slack_parcel_pending: string;

  @ApiProperty({ description: 'City abbreviation' })
  abbreviation: string;

  @ApiProperty({ description: 'Country' })
  country: string;

  @ApiProperty({ description: 'City facts' })
  city_facts: string;

  @ApiProperty({ description: 'Timezone' })
  timezone: string;

  @ApiProperty({ description: 'State' })
  state: string;

  @ApiProperty({ description: 'Cleaner instructions' })
  cleaner_instructions: string;

  @ApiProperty({ description: 'Cleaner Breezeway IDs' })
  cleaner_breezeaway_ids: string;
}

export class CitiesWithBreezewayResponseDto {
  @ApiProperty({
    description: 'List of cities',
    type: [CityDto],
  })
  cities: CityDto[];

  @ApiProperty({
    description: 'List of Breezeway users',
    type: [BreezewayUserDto],
  })
  breezewayUsers: BreezewayUserDto[];

  @ApiProperty({
    description: 'List of Breezeway companies',
    type: [BreezewayCompanyDto],
  })
  breezewayCompanies: BreezewayCompanyDto[];

  @ApiProperty({
    description: 'List of Breezeway properties',
    type: [BreezewayPropertyDto],
  })
  breezewayProperties: BreezewayPropertyDto[];
}
