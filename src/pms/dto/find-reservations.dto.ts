import {
  IsOptional,
  IsString,
  IsNumber,
  IsInt,
  IsArray,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { ApiProperty } from '@nestjs/swagger';
import { User } from 'src/users/schemas/user.schema';
import { ApiKey } from 'src/apikey/schemas/apikey.schema';

export class FindReservationsDto {
  @ApiPropertyOptional({ description: 'First name of the guest' })
  @IsOptional()
  @IsString()
  guestFirstName?: string;

  @ApiPropertyOptional({ description: 'Property ID' })
  @IsOptional()
  @IsString()
  propertyId?: string;

  @ApiPropertyOptional({ description: 'Last name of the guest' })
  @IsOptional()
  @IsString()
  guestLastName?: string;

  @ApiPropertyOptional({ description: 'Email of the guest' })
  @IsOptional()
  @IsString()
  guestEmail?: string;

  @ApiPropertyOptional({ description: 'Start date for check-in range' })
  @IsOptional()
  @Type(() => Date)
  checkInDateStart?: Date;

  @ApiPropertyOptional({ description: 'End date for check-in range' })
  @IsOptional()
  @Type(() => Date)
  checkInDateEnd?: Date;

  @ApiPropertyOptional({ description: 'Start date for check-out range' })
  @IsOptional()
  @Type(() => Date)
  checkOutDateStart?: Date;

  @ApiPropertyOptional({ description: 'End date for check-out range' })
  @IsOptional()
  @Type(() => Date)
  checkOutDateEnd?: Date;

  @ApiPropertyOptional({ description: 'Minimum price per client' })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  priceClientMin?: number;

  @ApiPropertyOptional({ description: 'Maximum price per client' })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  priceClientMax?: number;

  @ApiPropertyOptional({ description: 'Number of guests' })
  @IsOptional()
  @IsInt()
  @Type(() => Number)
  numberOfGuests?: number;

  @ApiPropertyOptional({
    description: 'Search term for guest name or reservation details',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'Page number', default: 1 })
  @IsOptional()
  @IsInt()
  @Type(() => Number)
  page?: number = 1;

  @ApiPropertyOptional({ description: 'Number of items per page', default: 10 })
  @IsOptional()
  @IsInt()
  @Type(() => Number)
  limit?: number = 10;

  @ApiPropertyOptional({
    description: 'Filters',
    isArray: true,
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Transform(({ value }) => {
    if (Array.isArray(value)) {
      return value; // Already an array
    }
    return typeof value === 'string' ? value.split(',') : []; // Split if it's a comma-separated string
  })
  filters?: string;

  @ApiPropertyOptional({
    description: 'Whether to filter for overbooked reservations only',
  })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  isOverbooked?: boolean;
}

export class ReservationResponseDto {
  @ApiProperty({ description: 'The unique identifier of the reservation' })
  id: string;

  @ApiProperty({
    description: 'The ID of the reservation in the external pms',
  })
  reservationId: string;

  @ApiProperty({
    description: 'The ID of the property associated with the reservation',
  })
  propertyId: string;

  @ApiProperty({
    description: 'The date and time when the reservation was last modified',
  })
  lastModified: Date;

  @ApiProperty({ description: 'The check-in date for the reservation' })
  checkInDate: Date;

  @ApiProperty({ description: 'The check-out date for the reservation' })
  checkOutDate: Date;

  @ApiProperty({ description: 'The number of guests for the reservation' })
  numberOfGuests: number;

  @ApiProperty({ description: 'The price charged to the client' })
  priceClient: number;

  @ApiProperty({ description: 'The chargeable price for the reservation' })
  chargeablePrice: number;

  @ApiProperty({
    description: 'Lead time of each propert (CheckIn Date - CreatedAt Date)',
  })
  leadTime: number;

  @ApiProperty({ description: 'The price after fees' })
  afterFees: number;

  @ApiProperty({ description: 'Block sub types' })
  subtype: number;

  @ApiProperty({ description: 'The price host earns per night' })
  afterFeesNightly: number;

  @ApiProperty({ description: 'The first name of the guest' })
  guestFirstName: string;

  @ApiProperty({ description: 'The last name of the guest' })
  guestLastName: string;

  @ApiProperty({ description: 'The email address of the guest' })
  guestEmail: string;

  @ApiProperty({ description: 'The phone number of the guest' })
  guestPhone: string;

  @ApiProperty({ description: 'The address of the guest' })
  guestAddress: string;

  @ApiProperty({ description: "The zip code of the guest's address" })
  guestZipCode: string;

  @ApiProperty({ description: 'The country of the guest' })
  guestCountry: string;

  @ApiProperty({
    description: 'Additional comments or notes for the reservation',
  })
  comments: string;

  @ApiProperty({ description: 'The public cleaning fee' })
  cleaningFeePublic: number;

  @ApiProperty({ description: 'Price sync was on while making reservation' })
  priceSyncOn: boolean;

  @ApiProperty({ description: 'The internal cleaning fee' })
  cleaningFeeInternal: number;

  @ApiProperty({ description: 'The length of stay in nights' })
  lengthOfStay: number;

  @ApiProperty({ description: 'The nightly rate for the reservation' })
  nightlyRate: number;

  @ApiProperty({ description: 'The status of the reservation' })
  reservationStatus: string;

  @ApiProperty({ description: 'The reservation ID in the external channel' })
  channelReservationId: string;

  @ApiProperty({ description: 'The payout amount to the owner' })
  ownerPayout: number;

  @ApiProperty({ description: 'The local tax amount' })
  localTax: number;

  @ApiProperty({ description: 'The fee charged by the channel' })
  channelFee: number;

  @ApiProperty({ description: 'The cancellation fee for the reservation' })
  cancellationFee: number;

  @ApiProperty({
    description: 'The owner of the reservation',
    type: () => User,
  })
  owner: User;

  @ApiProperty({
    description: 'The API key associated with the reservation',
    type: () => ApiKey,
  })
  apiKey: ApiKey;

  @ApiProperty({
    description: 'The channel through which the reservation was made',
  })
  channel: string;

  @ApiProperty({
    description: 'The pms through which the reservation was made',
  })
  pms: string;

  @ApiProperty({ description: 'The name of the property' })
  name: string;

  @ApiProperty({ description: 'The overbooked status of the reservation' })
  isOverbooked: boolean;

  @ApiProperty({ description: 'The friends family status of the reservation' })
  isFriendsFamily: boolean;

  @ApiProperty({ description: 'The date to for melted' })
  dateToForMelted: Date;
}

export class UpdateReservationDto {
  @ApiPropertyOptional({
    description: 'After fees field',
    required: false,
  })
  @IsOptional()
  @IsNumber()
  afterFeesNightly?: number;
}
