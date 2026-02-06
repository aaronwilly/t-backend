import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class GetZendeskTicketDto {
  @ApiProperty({
    description: 'Secret Key',
    example: 'a8c78a6sdasd8as9d8asd7',
  })
  @IsString({
    message: 'Secret must be a string',
  })
  secret: string;
}
