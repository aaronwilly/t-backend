import { ApiProperty } from '@nestjs/swagger';

export class ReservationOptionDto {
  @ApiProperty({ description: 'Reservation ID' })
  id: string;

  @ApiProperty({ description: 'Reservation ID for display' })
  reservationId: string;

  @ApiProperty({ description: 'Guest name' })
  guestName: string;

  @ApiProperty({ description: 'Property name' })
  propertyName: string;

  @ApiProperty({ description: 'Check-in date' })
  checkInDate: Date;

  @ApiProperty({ description: 'Check-out date' })
  checkOutDate: Date;

  @ApiProperty({ description: 'Reservation status' })
  status: string;
}

export class ReservationOptionsResponseDto {
  @ApiProperty({ type: [ReservationOptionDto] })
  data: ReservationOptionDto[];

  @ApiProperty({ description: 'Total count' })
  total: number;
}
