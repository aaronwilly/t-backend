import { ApiProperty } from '@nestjs/swagger';
import { IsNumber } from 'class-validator';

export class DeleteMessageTemplateDto {
  @ApiProperty({
    description: 'Unique identifier for the message template to delete',
  })
  @IsNumber()
  id: number;
}
