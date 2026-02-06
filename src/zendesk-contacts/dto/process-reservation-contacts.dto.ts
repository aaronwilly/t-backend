import { IsString } from 'class-validator';

export class ProcessReservationContactsDto {
  @IsString()
  reservation_id: string;
}
