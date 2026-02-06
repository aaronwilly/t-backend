import { IsNumber, IsString } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AIResponseQueryDto {
  @ApiProperty({
    description: 'User Input',
    example: 'I want to cancel my reservation',
  })
  @IsString({ message: 'User Input must be a string' })
  userInput: string;

  @ApiPropertyOptional({ description: 'Ticket ID', example: 66148 })
  @IsNumber()
  @Type(() => Number)
  ticket_id: number;

  @ApiProperty({
    description: 'Secret Key',
    example: 'a8c78a6sdasd8as9d8asd7',
  })
  @IsString({
    message: 'Secret must be a string',
  })
  secret: string;
}
