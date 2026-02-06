import { IsOptional, IsString, IsBoolean, IsEnum } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum TicketStatus {
  new = 'new',
  open = 'open',
  inProgress = 'in-progress',
  pending = 'pending',
  hold = 'hold',
  solved = 'solved',
  closed = 'closed',
}

export enum QueryType {
  manual = 'manual',
  aiQuery = 'ai-query',
}

export class AISearchDto {
  @ApiProperty({
    description: 'Query Type',
    example: QueryType.aiQuery,
    enum: QueryType,
  })
  @IsEnum(QueryType)
  @Type(() => String)
  queryType: QueryType = QueryType.aiQuery;

  @ApiPropertyOptional({
    description: 'Return Data Only',
    example: 'false',
  })
  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  returnDataOnly: boolean = false;

  @ApiProperty({
    description: 'Prompt',
    example: 'Most recent comments over the last 10 hours and enable summary',
  })
  @IsString({
    message: 'Prompt must be a string',
  })
  prompt: string =
    'Most recent comments over the last 10 hours and enable summary';

  @ApiProperty({
    description: 'Secret Key',
    example: 'a8c78a6sdasd8as9d8asd7',
  })
  @IsString({
    message: 'Secret must be a string',
  })
  secret: string;

  @ApiPropertyOptional({
    description: 'Comments Start Date',
    example: '2021-01-01',
  })
  @IsOptional()
  @IsString({
    message: 'Comments Start Date must be a string',
  })
  commentsStartDate?: string;

  @ApiPropertyOptional({
    description: 'Comments End Date',
    example: '2021-01-01',
  })
  @IsOptional()
  @IsString({
    message: 'Comments End Date must be a string',
  })
  commentsEndDate?: string;

  @ApiPropertyOptional({
    description: 'Ticket Status',
    example: TicketStatus.new,
    enum: TicketStatus,
  })
  @IsOptional()
  @IsEnum(TicketStatus)
  @Type(() => String)
  ticketStatus: TicketStatus = TicketStatus.new;
}
