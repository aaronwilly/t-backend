import { IsArray, IsNumber, IsOptional, IsString } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class FilterTicketsDto {
  @ApiProperty({
    description: 'Secret Key for authentication',
    example: 'a8c78a6sdasd8as9d8asd7',
  })
  @IsString({
    message: 'Secret must be a string',
  })
  secret: string;

  @ApiPropertyOptional({
    description: 'Array of status numbers to include from results',
    example: [0, 1],
    type: [Number],
  })
  @IsOptional()
  @IsArray({
    message: 'Include statuses must be an array',
  })
  @IsNumber({}, { each: true, message: 'Each status must be a number' })
  @Type(() => Number)
  include_statuses?: number[];

  @ApiPropertyOptional({
    description: 'Array of ticket IDs to filter by',
    example: [12345, 67890, 11111],
    type: [Number],
  })
  @IsOptional()
  @IsArray({
    message: 'Ticket IDs must be an array',
  })
  @IsNumber({}, { each: true, message: 'Each ticket ID must be a number' })
  @Type(() => Number)
  ticket_ids?: number[];

  @ApiPropertyOptional({
    description: 'Limit the number of results returned',
    example: 50,
    default: 100,
  })
  @IsOptional()
  @IsNumber({}, { message: 'Limit must be a number' })
  @Type(() => Number)
  limit?: number = 100;

  @ApiPropertyOptional({
    description: 'Skip a number of results for pagination',
    example: 0,
    default: 0,
  })
  @IsOptional()
  @IsNumber({}, { message: 'Skip must be a number' })
  @Type(() => Number)
  skip?: number = 0;
}
