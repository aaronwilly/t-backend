import { ApiProperty } from '@nestjs/swagger';

class ZendeskUserFieldsDto {
  @ApiProperty({
    description: 'Admin portal URL',
    example: 'https://admin.example.com',
    required: false,
  })
  admin_portal_url?: string;

  @ApiProperty({
    description: 'Internal name of the apartment',
    example: 'Apt 101',
    required: false,
  })
  apartment_internal_name?: string;

  @ApiProperty({
    description: 'Name of the building',
    example: 'Sunset Towers',
    required: false,
  })
  building_name?: string;

  @ApiProperty({
    description: 'City of interest',
    example: 'New York',
    required: false,
  })
  city_of_interest?: string;

  @ApiProperty({
    description: 'Client type',
    example: 'Corporate',
    required: false,
  })
  client_type?: string;

  @ApiProperty({
    description: 'Start date',
    example: '2024-01-01',
    required: false,
  })
  date_from?: string;

  @ApiProperty({
    description: 'End date',
    example: '2024-12-31',
    required: false,
  })
  date_to?: string;

  @ApiProperty({
    description: 'Hyatus user ID',
    example: 12345,
    required: false,
  })
  hyatus_user_id?: number;

  @ApiProperty({
    description: 'Property ID',
    example: 'PROP12345',
    required: false,
  })
  property_id?: string;

  @ApiProperty({
    description: 'Reservation ID',
    example: 67890,
    required: false,
  })
  reservation_id?: number;

  @ApiProperty({
    description: 'Multi-unit ID',
    example: 56789,
    required: false,
  })
  ru_multiunit_id?: number;

  @ApiProperty({
    description: 'Slack ID',
    example: 'U12345678',
    required: false,
  })
  slack_id?: string;
}

export class AddZendeskUserResponseDto {
  @ApiProperty({ description: 'Unique user ID', example: 123456 })
  id: number;

  @ApiProperty({
    description: 'Zendesk profile URL',
    example: 'https://zendesk.com/user/123456',
  })
  url: string;

  @ApiProperty({ description: 'Full name of the user', example: 'John Doe' })
  name: string;

  @ApiProperty({
    description: 'Email address of the user',
    example: 'john.doe@example.com',
  })
  email: string;

  @ApiProperty({
    description: 'User creation timestamp',
    example: '2024-01-01T12:00:00Z',
  })
  created_at: string;

  @ApiProperty({
    description: 'Last update timestamp',
    example: '2024-01-15T12:00:00Z',
  })
  updated_at: string;

  @ApiProperty({
    description: 'Time zone of the user',
    example: 'America/New_York',
  })
  time_zone: string;

  @ApiProperty({
    description: 'IANA time zone of the user',
    example: 'US/Eastern',
  })
  iana_time_zone: string;

  @ApiProperty({
    description: 'Phone number of the user',
    example: '+1234567890',
    required: false,
  })
  phone?: string;

  @ApiProperty({ description: 'Shared phone number flag', example: false })
  shared_phone_number: boolean;

  @ApiProperty({
    description: 'User profile photo URL',
    example: 'https://example.com/photo.jpg',
    required: false,
  })
  photo?: string;

  @ApiProperty({ description: 'Locale ID', example: 1 })
  locale_id: number;

  @ApiProperty({ description: 'Locale code', example: 'en-US' })
  locale: string;

  @ApiProperty({
    description: 'Organization ID',
    example: 123456,
    required: false,
  })
  organization_id?: number;

  @ApiProperty({ description: 'User role', example: 'end-user' })
  role: string;

  @ApiProperty({ description: 'Verification status', example: true })
  verified: boolean;

  @ApiProperty({
    description: 'External ID',
    example: 'ext-123456',
    required: false,
  })
  external_id?: string;

  @ApiProperty({
    description: 'Tags assigned to the user',
    example: ['tag1', 'tag2'],
    type: [String],
  })
  tags: string[];

  @ApiProperty({ description: 'User alias', example: 'JDoe', required: false })
  alias?: string;

  @ApiProperty({ description: 'Account active status', example: true })
  active: boolean;

  @ApiProperty({ description: 'Shared account flag', example: false })
  shared: boolean;

  @ApiProperty({ description: 'Shared agent status', example: false })
  shared_agent: boolean;

  @ApiProperty({
    description: 'Last login timestamp',
    example: '2024-01-20T12:00:00Z',
    required: false,
  })
  last_login_at?: string;

  @ApiProperty({
    description: 'Two-factor authentication enabled flag',
    example: true,
    required: false,
  })
  two_factor_auth_enabled?: boolean;

  @ApiProperty({
    description: 'User signature',
    example: 'Best regards, John Doe',
    required: false,
  })
  signature?: string;

  @ApiProperty({
    description: 'Additional user details',
    example: 'Important client',
    required: false,
  })
  details?: string;

  @ApiProperty({
    description: 'User notes',
    example: 'VIP customer',
    required: false,
  })
  notes?: string;

  @ApiProperty({ description: 'Role type ID', example: 2, required: false })
  role_type?: number;

  @ApiProperty({ description: 'Custom role ID', example: 5, required: false })
  custom_role_id?: number;

  @ApiProperty({ description: 'Moderator flag', example: true })
  moderator: boolean;

  @ApiProperty({
    description: 'Ticket restriction',
    example: 'organization',
    required: false,
  })
  ticket_restriction?: string;

  @ApiProperty({ description: 'Private comments only flag', example: false })
  only_private_comments: boolean;

  @ApiProperty({ description: 'Restricted agent flag', example: false })
  restricted_agent: boolean;

  @ApiProperty({ description: 'Suspended account flag', example: false })
  suspended: boolean;

  @ApiProperty({
    description: 'Default group ID',
    example: 123,
    required: false,
  })
  default_group_id?: number;

  @ApiProperty({ description: 'Report CSV flag', example: true })
  report_csv: boolean;

  @ApiProperty({
    description: 'Custom user fields',
    type: ZendeskUserFieldsDto,
  })
  user_fields: ZendeskUserFieldsDto;
}
