import { ApiProperty } from '@nestjs/swagger';
import { IsNumber } from 'class-validator';
import { Transform } from 'class-transformer';

export class RemoveAutoMessagesDto {
  @ApiProperty({
    description: 'Auto message ID to remove',
    example: 1,
  })
  @IsNumber()
  @Transform(({ value }) => parseInt(value))
  id: number;
}
