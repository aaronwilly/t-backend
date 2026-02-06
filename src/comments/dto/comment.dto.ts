import {
  IsString,
  IsOptional,
  IsEnum,
  IsBoolean,
  IsNumber,
  IsDateString,
  IsArray,
  IsInt,
  Min,
  Max,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CommentType } from '../entities/comment.entity';
import { ParentType } from '../../tasks/entities/task-comment.entity';

export class CommentDto {
  @ApiProperty({ description: 'Unique identifier for the comment' })
  @IsNumber()
  id: number;

  @ApiProperty({ description: 'Comment content' })
  @IsString()
  content: string;

  @ApiPropertyOptional({
    description: 'Optional reservation ID for linked comments',
  })
  @IsOptional()
  @IsString()
  reservation_id?: string;

  @ApiProperty({ description: 'Parent type of the comment', enum: ParentType })
  @IsEnum(ParentType)
  parent_type: ParentType;

  @ApiPropertyOptional({ description: 'Link ID based on parent type' })
  @IsOptional()
  @IsString()
  link_id?: string;

  @ApiProperty({ description: 'User ID who created the comment' })
  @IsNumber()
  user_id: number;

  @ApiProperty({ description: 'Email of user who created the comment' })
  @IsString()
  user_email: string;

  @ApiProperty({ description: 'Type of comment', enum: CommentType })
  @IsEnum(CommentType)
  comment_type: CommentType;

  @ApiProperty({ description: 'Whether the comment is pinned' })
  @IsBoolean()
  is_pinned: boolean;

  @ApiProperty({ description: 'Creation timestamp' })
  @IsDateString()
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  @IsDateString()
  updated_at: Date;

  @ApiPropertyOptional({ description: 'Soft delete timestamp' })
  @IsOptional()
  @IsDateString()
  deleted_at?: Date;

  @ApiPropertyOptional({
    description: 'Tags for categorizing comments',
    type: [String],
    example: ['payment', 'check-in'],
  })
  @IsOptional()
  @IsArray()
  tags?: string[];
}

export class CreateCommentDto {
  @ApiProperty({ description: 'Comment content' })
  @IsString()
  @Transform(({ value }) => value?.trim())
  content: string;

  @ApiPropertyOptional({
    description: 'Optional reservation ID to link comment to',
  })
  @IsOptional()
  @IsString()
  reservation_id?: string;

  @ApiPropertyOptional({
    description: 'Parent type of the comment',
    enum: ParentType,
  })
  @IsOptional()
  @IsEnum(ParentType)
  parent_type?: ParentType;

  @ApiPropertyOptional({ description: 'Link ID based on parent type' })
  @IsOptional()
  @IsString()
  link_id?: string;

  @ApiPropertyOptional({
    description: 'Type of comment',
    enum: CommentType,
    default: CommentType.USER,
  })
  @IsOptional()
  @IsEnum(CommentType)
  comment_type?: CommentType;

  @ApiPropertyOptional({
    description:
      'Tags for categorizing comments (e.g., ["payment", "check-in", "check-out"])',
    type: [String],
    example: ['payment', 'check-in'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}

export class UpdateCommentDto {
  @ApiPropertyOptional({ description: 'Updated comment content' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => value?.trim())
  content?: string;

  @ApiPropertyOptional({
    description:
      'Updated tags for categorizing comments (e.g., ["payment", "check-in", "check-out"])',
    type: [String],
    example: ['payment', 'check-in'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}

export class FindCommentsDto {
  @ApiPropertyOptional({ description: 'Filter by reservation ID' })
  @IsOptional()
  @IsString()
  reservation_id?: string;

  @ApiPropertyOptional({
    description: 'Filter by parent type',
    enum: ParentType,
  })
  @IsOptional()
  @IsEnum(ParentType)
  parent_type?: ParentType;

  @ApiPropertyOptional({ description: 'Filter by link ID' })
  @IsOptional()
  @IsString()
  link_id?: string;

  @ApiPropertyOptional({ description: 'Filter by user ID' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  user_id?: number;

  @ApiPropertyOptional({ description: 'Filter by user email' })
  @IsOptional()
  @IsString()
  user_email?: string;

  @ApiPropertyOptional({
    description: 'Show only unattached comments (no reservation_id)',
  })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  unattached?: boolean;

  @ApiPropertyOptional({
    description: 'Filter by comment type',
    enum: CommentType,
  })
  @IsOptional()
  @IsEnum(CommentType)
  comment_type?: CommentType;

  @ApiPropertyOptional({ description: 'Show only pinned comments' })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  is_pinned?: boolean;

  @ApiPropertyOptional({
    description: 'Number of comments to return',
    default: 50,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 50;

  @ApiPropertyOptional({
    description: 'Page number for pagination',
    default: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    description: 'Number of comments to skip',
    default: 0,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number = 0;

  @ApiPropertyOptional({
    description: 'Field to order by',
    default: 'created_at',
  })
  @IsOptional()
  @IsString()
  order_by?: string = 'created_at';

  @ApiPropertyOptional({
    description: 'Order direction',
    enum: ['ASC', 'DESC'],
    default: 'DESC',
  })
  @IsOptional()
  @IsString()
  order_direction?: 'ASC' | 'DESC' = 'DESC';

  @ApiPropertyOptional({
    description: 'Filter comments from this date onwards',
  })
  @IsOptional()
  @IsDateString()
  from_date?: string;

  @ApiPropertyOptional({ description: 'Filter comments up to this date' })
  @IsOptional()
  @IsDateString()
  to_date?: string;

  @ApiPropertyOptional({
    description: 'Search term to filter by content or link_id',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description:
      'Filter by tags (comma-separated for multiple tags, e.g., "payment,check-in")',
    example: 'payment,check-in',
  })
  @IsOptional()
  @IsString()
  tags?: string;
}

export class CommentsResponseDto {
  @ApiProperty({ description: 'Array of comments', type: [CommentDto] })
  @IsArray()
  comments: CommentDto[];

  @ApiProperty({ description: 'Total number of comments matching the query' })
  @IsNumber()
  total: number;

  @ApiProperty({ description: 'Number of comments returned in this response' })
  @IsNumber()
  count: number;

  @ApiProperty({ description: 'Current page' })
  @IsNumber()
  page: number;

  @ApiProperty({ description: 'Current offset' })
  @IsNumber()
  offset: number;

  @ApiProperty({ description: 'Limit used for this query' })
  @IsNumber()
  limit: number;
}

export class PinCommentDto {
  @ApiProperty({ description: 'Whether to pin or unpin the comment' })
  @IsBoolean()
  is_pinned: boolean;
}

export class CommentTagOptionDto {
  @ApiProperty({ description: 'Tag value' })
  @IsString()
  value: string;

  @ApiProperty({ description: 'Tag label for display (same as value)' })
  @IsString()
  label: string;

  @ApiProperty({ description: 'Number of comments with this tag' })
  @IsNumber()
  count: number;
}

export class CommentTagOptionsResponseDto {
  @ApiProperty({
    description: 'Available comment tag options with usage counts',
    type: [CommentTagOptionDto],
  })
  tags: CommentTagOptionDto[];
}
