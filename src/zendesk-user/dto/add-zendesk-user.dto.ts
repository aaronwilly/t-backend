import { ApiProperty } from '@nestjs/swagger';
import { IsNumber } from 'class-validator';

export class AddZendeskUserDto {
  @ApiProperty({
    description: 'User ID',
    example: 1,
  })
  @IsNumber(
    {
      allowNaN: false,
    },
    {
      message: 'Account ID must be a number',
    },
  )
  account_id: number;
}
