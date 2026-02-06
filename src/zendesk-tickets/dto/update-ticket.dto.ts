import { IsNotEmpty, IsString } from 'class-validator';

export class UpdateTicketDto {
  @IsString()
  @IsNotEmpty()
  secret: string;
}
