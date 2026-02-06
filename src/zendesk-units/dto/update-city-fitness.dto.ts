import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsNumber, IsString } from 'class-validator';

export class UpdatePrimaryGuestCityFitnessDto {
  @ApiProperty({
    description: 'Reservation ID',
    example: '144112934',
  })
  @IsString()
  @IsNotEmpty()
  reservationId: string;

  @ApiProperty({
    description: 'City Fitness status for the primary guest',
    example: true,
  })
  @IsBoolean()
  @IsNotEmpty()
  isCityFitnessGuest: boolean;
}

export class UpdateAdditionalGuestCityFitnessDto {
  @ApiProperty({
    description: 'Additional Guest ID',
    example: 12345,
  })
  @IsNumber()
  @IsNotEmpty()
  guestId: number;

  @ApiProperty({
    description: 'City Fitness Guest status',
    example: true,
  })
  @IsBoolean()
  @IsNotEmpty()
  isCityFitnessGuest: boolean;
}
