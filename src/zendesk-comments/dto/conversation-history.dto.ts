import {
  IsOptional,
  IsNumber,
  IsString,
  IsEnum,
  IsArray,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum SortOrder {
  ASC = 'asc',
  DESC = 'desc',
}

export enum MessagingChannel {
  TEXT = 'text',
  EMAIL = 'email',
  DIRECT = 'direct',
  PHONE = 'phone',
  WEB = 'web',
  API = 'api',
  CHAT = 'chat',
  VOICE = 'voice',
  FACEBOOK = 'facebook',
  TWITTER = 'twitter',
}

export enum SearchMode {
  SIMPLE = 'simple',
  SEMANTIC = 'semantic',
  HYBRID = 'hybrid',
}

export class ConversationHistoryQueryDto {
  @ApiPropertyOptional({
    description: 'Search term to filter conversations by content',
    example: 'checkout issue',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description:
      'Search mode: simple (regex), semantic (AI embeddings), or hybrid (both)',
    example: SearchMode.HYBRID,
    enum: SearchMode,
    default: SearchMode.HYBRID,
  })
  @IsOptional()
  @IsEnum(SearchMode)
  search_mode?: SearchMode = SearchMode.HYBRID;

  @ApiPropertyOptional({
    description: 'Minimum similarity score for semantic search (0-1)',
    example: 0.7,
    minimum: 0,
    maximum: 1,
  })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  similarity_threshold?: number = 0.7;

  @ApiPropertyOptional({
    description: 'Maximum number of results to return from semantic search',
    example: 50,
    default: 50,
  })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  max_semantic_results?: number = 50;

  @ApiPropertyOptional({
    description: 'User ID to fetch all reservations for a specific user',
    example: 12345,
  })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  user_id?: number;

  @ApiPropertyOptional({
    description:
      'Reservation ID to filter conversations, or "all" to fetch all user reservations. If user_id is provided, this will filter within that user\'s reservations',
    example: 142712824,
    oneOf: [{ type: 'number' }, { type: 'string', enum: ['all'] }],
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === 'all') return 'all';
    const num = Number(value);
    return isNaN(num) ? value : num;
  })
  reservation_id?: number | 'all';

  @IsOptional()
  @IsArray()
  @Transform(({ value }) => {
    if (Array.isArray(value)) {
      return value;
    }
    return typeof value === 'string' ? value.split(',') : [];
  })
  channels?: MessagingChannel[];

  @ApiPropertyOptional({
    description: 'Sort order for tickets (by last comment date)',
    example: SortOrder.DESC,
    enum: SortOrder,
    default: SortOrder.DESC,
  })
  @IsOptional()
  @IsEnum(SortOrder)
  sort_order?: SortOrder = SortOrder.DESC;

  @ApiPropertyOptional({
    description: 'Number of tickets to return per page',
    example: 20,
    default: 20,
  })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  limit?: number = 20;

  @ApiPropertyOptional({
    description: 'Page number for pagination',
    example: 1,
    default: 1,
  })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  page?: number = 1;

  @ApiPropertyOptional({
    description: 'Start date for filtering conversations (ISO string)',
    example: '2024-01-01T00:00:00.000Z',
  })
  @IsOptional()
  @IsString()
  start_date?: string;

  @ApiPropertyOptional({
    description: 'End date for filtering conversations (ISO string)',
    example: '2024-12-31T23:59:59.999Z',
  })
  @IsOptional()
  @IsString()
  end_date?: string;
}

export class ConversationHistoryResponseDto {
  @ApiProperty({
    description: 'Array of tickets with their comments',
  })
  tickets: TicketWithCommentsDto[];

  @ApiProperty({
    description: 'Total number of tickets matching the criteria',
  })
  total: number;

  @ApiProperty({
    description: 'Available messaging channels for filtering',
    type: [String],
  })
  available_channels: string[];

  @ApiProperty({
    description:
      'Available reservation IDs for filtering. Includes "all" option when user has multiple reservations',
    type: [String],
    example: ['all', 142712824, 142712825],
  })
  available_reservation_ids: (number | string)[];
}

export class TicketWithCommentsDto {
  @ApiProperty({
    description: 'Ticket ID',
  })
  id: number;

  @ApiProperty({
    description: 'Reservation ID associated with the ticket',
  })
  reservation_id?: number;

  @ApiProperty({
    description: 'Requester email',
  })
  requester_email?: string;

  @ApiProperty({
    description: 'Requester phone',
  })
  requester_phone?: string;

  @ApiProperty({
    description: 'Ticket creation date',
  })
  created_at: Date;

  @ApiProperty({
    description: 'Last comment date',
  })
  last_comment_at?: Date;

  @ApiProperty({
    description: 'Auto-generated summary title for the ticket',
  })
  summary_title?: string;

  @ApiProperty({
    description: 'Zendesk ticket URL',
  })
  zendesk_ticket_url?: string;

  @ApiProperty({
    description: 'Array of comments for this ticket, sorted by date descending',
  })
  comments: CommentDto[];
}

export class CommentDto {
  @ApiProperty({
    description: 'Comment ID',
  })
  id: number;

  @ApiProperty({
    description: 'Ticket ID this comment belongs to',
  })
  ticket_id: number;

  @ApiProperty({
    description: 'Comment body text',
  })
  body?: string;

  @ApiProperty({
    description: 'Plain text version of the comment',
  })
  plain_body?: string;

  @ApiProperty({
    description: 'Whether the comment is public',
  })
  public: boolean;

  @ApiProperty({
    description: 'Comment creation date',
  })
  created_at: Date;

  @ApiProperty({
    description: 'Messaging channel information',
  })
  via: {
    channel: string;
    source: {
      from: Record<string, any>;
      to: Record<string, any>;
      rel: string | null;
    };
  };

  @ApiProperty({
    description: 'Author information',
  })
  author_id?: any;
}
