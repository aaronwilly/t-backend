import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsNumber, IsOptional, IsString } from 'class-validator';

export class CreateZendeskCommentDto {
  @ApiProperty({
    description: 'Ticket ID',
    example: 1,
  })
  @IsNumber(
    {
      allowNaN: false,
    },
    {
      message: 'Ticket ID must be a number',
    },
  )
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

export class ReclassifyNewReservationDto {
  @ApiPropertyOptional({
    description: "User's email",
    example: 'test@gmail.com',
    required: false,
  })
  @IsOptional()
  @IsEmail(
    {},
    {
      message: 'Email must be a valid email',
    },
  )
  email?: string;

  @ApiPropertyOptional({
    description: "User's phone number",
    example: '+1234567890',
    required: false,
  })
  @IsOptional()
  @IsString({
    message: 'Phone must be a string',
  })
  phone?: string;

  @ApiProperty({
    description: 'Secret Key',
    example: 'a8c78a6sdasd8as9d8asd7',
  })
  @IsString({
    message: 'Secret must be a string',
  })
  secret: string;
}
