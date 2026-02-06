import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsEnum,
  IsArray,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { ParentType, CommentType } from '../entities/task-comment.entity';

export class CreateCommentDto {
  @ApiProperty({ description: 'Comment content' })
  @IsString()
  @IsNotEmpty()
  content: string;

  @ApiProperty({
    description: 'Task ID (for backward compatibility)',
    example: 1,
    required: false,
  })
  @IsString()
  @IsOptional()
  task_id?: number;

  @ApiProperty({
    description: 'Parent type of the comment',
    enum: ParentType,
    example: ParentType.TASK,
  })
  @IsEnum(ParentType)
  @IsOptional()
  @Transform(({ value }) => {
    // Handle multipart/form-data which may send empty strings
    if (!value || value === '') return undefined;
    return value;
  })
  parent_type?: ParentType;

  @ApiProperty({ description: 'Link ID based on parent type', required: false })
  @IsString()
  @IsOptional()
  link_id?: string;

  @ApiProperty({
    description: 'Comment type',
    enum: CommentType,
    example: CommentType.USER,
    required: false,
  })
  @IsEnum(CommentType)
  @IsOptional()
  comment_type?: CommentType;

  @ApiProperty({
    description:
      'Array of attachment objects with url, filename, size, and contentType',
    required: false,
    type: 'array',
    items: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        filename: { type: 'string' },
        size: { type: 'number' },
        contentType: { type: 'string' },
      },
    },
  })
  @IsOptional()
  attachments?: Array<{
    url: string;
    filename: string;
    size: number;
    contentType: string;
  }>;

  @ApiProperty({
    description:
      'Tags for categorizing comments (e.g., ["payment", "check-in", "check-out"])',
    required: false,
    type: [String],
    example: ['payment', 'check-in'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Transform(({ value }) => {
    // Handle multipart/form-data which may send arrays as comma-separated strings
    if (!value) return undefined;
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') {
      // Handle comma-separated string
      return value
        .split(',')
        .map((tag) => tag.trim())
        .filter((tag) => tag.length > 0);
    }
    return undefined;
  })
  tags?: string[];
}

export class CommentDto {
  @ApiProperty({ description: 'Comment ID' })
  id: number;

  @ApiProperty({
    description: 'Task ID (for backward compatibility)',
    required: false,
  })
  task_id?: string;

  @ApiProperty({ description: 'Comment content' })
  content: string;

  @ApiProperty({ description: 'Parent type of the comment', enum: ParentType })
  parent_type: ParentType;

  @ApiProperty({ description: 'Link ID based on parent type', required: false })
  link_id?: string;

  @ApiProperty({ description: 'User who created the comment' })
  user_id: number;

  @ApiProperty({ description: 'User email who created the comment' })
  user_email: string;

  @ApiProperty({
    description: 'Username of the user who created the comment',
    required: false,
  })
  username?: string;

  @ApiProperty({
    description: 'Full name of the user who created the comment',
    required: false,
  })
  user_full_name?: string;

  @ApiProperty({
    description: 'Slack profile ID of the user who created the comment',
    required: false,
  })
  slack_profile_id?: string;

  @ApiProperty({
    description: 'Slack profile URL of the user who created the comment',
    required: false,
  })
  slack_profile_url?: string;

  @ApiProperty({
    description:
      'Slack profile ID in camelCase (for consistency with Zendesk agents)',
    required: false,
  })
  slackProfileId?: string;

  @ApiProperty({
    description:
      'Slack profile URL in camelCase (for consistency with Zendesk agents)',
    required: false,
  })
  slackUrl?: string;

  @ApiProperty({
    description:
      'Person object similar to Zendesk agents (firstName, lastName, email)',
    required: false,
  })
  person?: {
    firstName: string;
    lastName: string;
    email: string;
  };

  @ApiProperty({ description: 'Comment type', enum: CommentType })
  comment_type: CommentType;

  @ApiProperty({ description: 'Whether the comment is pinned' })
  is_pinned: boolean;

  @ApiProperty({ description: 'Creation timestamp' })
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  updated_at: Date;

  @ApiProperty({ description: 'Soft delete timestamp', required: false })
  deleted_at?: Date;

  @ApiProperty({
    description:
      'Array of attachment objects with url, filename, size, and contentType',
    required: false,
    type: 'array',
    items: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        filename: { type: 'string' },
        size: { type: 'number' },
        contentType: { type: 'string' },
      },
    },
  })
  attachments?: Array<{
    url: string;
    filename: string;
    size: number;
    contentType: string;
  }>;

  @ApiProperty({
    description: 'Tags for categorizing comments',
    required: false,
    type: [String],
    example: ['payment', 'check-in'],
  })
  tags?: string[];
}

export class UpdateCommentDto {
  @ApiProperty({ description: 'Comment content' })
  @IsString()
  @IsNotEmpty()
  @IsOptional()
  content?: string;

  @ApiProperty({
    description:
      'Array of attachment objects with url, filename, size, and contentType',
    required: false,
    type: 'array',
    items: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        filename: { type: 'string' },
        size: { type: 'number' },
        contentType: { type: 'string' },
      },
    },
  })
  @IsOptional()
  attachments?: Array<{
    url: string;
    filename: string;
    size: number;
    contentType: string;
  }>;

  @ApiProperty({
    description:
      'Updated tags for categorizing comments (e.g., ["payment", "check-in", "check-out"])',
    type: [String],
    example: ['payment', 'check-in'],
    required: false,
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Transform(({ value }) => {
    // Handle multipart/form-data which may send arrays as comma-separated strings
    if (!value) return undefined;
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') {
      // Handle comma-separated string
      return value
        .split(',')
        .map((tag) => tag.trim())
        .filter((tag) => tag.length > 0);
    }
    return undefined;
  })
  tags?: string[];
}

export class FindCommentsDto {
  @ApiProperty({
    description: 'Parent type to filter by',
    enum: ParentType,
    required: false,
  })
  @IsEnum(ParentType)
  @IsOptional()
  parent_type?: ParentType;

  @ApiProperty({ description: 'Link ID to filter by', required: false })
  @IsString()
  @IsOptional()
  link_id?: string;

  @ApiProperty({
    description: 'Comment type to filter by',
    enum: CommentType,
    required: false,
  })
  @IsEnum(CommentType)
  @IsOptional()
  comment_type?: CommentType;

  @ApiProperty({ description: 'Page number', example: 1, required: false })
  @Type(() => Number)
  @IsNumber()
  @IsOptional()
  page?: number;

  @ApiProperty({ description: 'Items per page', example: 50, required: false })
  @Type(() => Number)
  @IsNumber()
  @IsOptional()
  limit?: number;

  @ApiProperty({
    description: 'Search term to filter by content or link_id',
    required: false,
  })
  @IsString()
  @IsOptional()
  search?: string;

  @ApiProperty({ description: 'Filter by user email', required: false })
  @IsString()
  @IsOptional()
  user_email?: string;

  @ApiProperty({
    description:
      'Filter by tags (comma-separated for multiple tags, e.g., "payment,check-in")',
    required: false,
    example: 'payment,check-in',
  })
  @IsString()
  @IsOptional()
  tags?: string;
}

export class CommentsResponseDto {
  @ApiProperty({ description: 'List of comments', type: [CommentDto] })
  comments: CommentDto[];

  @ApiProperty({ description: 'Total number of comments' })
  total: number;

  @ApiProperty({ description: 'Current page' })
  page: number;

  @ApiProperty({ description: 'Items per page' })
  limit: number;
}
