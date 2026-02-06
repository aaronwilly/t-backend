import { ApiProperty } from '@nestjs/swagger';

export class ReservationDto {
  @ApiProperty({ description: 'Reservation ID' })
  id: string;

  @ApiProperty({ description: 'Listing name' })
  listing_name: string;

  @ApiProperty({ description: 'Listing nickname' })
  nickname: string;

  @ApiProperty({ description: 'City' })
  city: string;

  @ApiProperty({ description: 'Check-in date' })
  date_from: Date;

  @ApiProperty({ description: 'Check-out date' })
  date_to: Date;

  @ApiProperty({ description: 'Reservation status' })
  status: string;

  @ApiProperty({ description: 'Channel name' })
  channel_name: string;
}

export class UserDto {
  @ApiProperty({ description: 'User ID' })
  id: string;

  @ApiProperty({ description: 'User name' })
  name: string;

  @ApiProperty({ description: 'User email' })
  email: string;

  @ApiProperty({ description: 'User phone' })
  phone: string;

  @ApiProperty({ description: 'User creation date' })
  created_at: Date;

  @ApiProperty({ description: 'Linked contact_info IDs', type: [Number] })
  contact_info_ids: number[];
}

export class UserDetailsDto {
  @ApiProperty({ description: 'User details', type: UserDto })
  user: UserDto;

  @ApiProperty({ description: 'User reservations', type: [ReservationDto] })
  reservations: ReservationDto[];
}
