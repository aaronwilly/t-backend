import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

export enum CommentType {
  USER = 'user',
  ZENDESK_INTERNAL = 'zendesk_internal',
  SYSTEM = 'system',
}

export enum ParentType {
  INTERNAL_NAME = 'internal_name',
  TASK = 'task',
  GENERAL = 'general',
  RESERVATION = 'reservation',
  CITY = 'city',
  BUILDING = 'building',
  ZENDESK_USER = 'zendesk_user',
  USER = 'user',
}

@Entity('task_comments')
export class TaskComment {
  @ApiProperty({ description: 'Unique identifier for the comment' })
  @PrimaryGeneratedColumn('increment', { type: 'bigint' })
  id: number;

  @ApiProperty({
    description: 'Task ID (for backward compatibility)',
    required: false,
  })
  @Column({ type: 'bigint', nullable: true })
  task_id?: number;

  @ApiProperty({ description: 'Comment content' })
  @Column({ type: 'text' })
  content: string;

  @ApiProperty({ description: 'Parent type of the comment', enum: ParentType })
  @Column({ type: 'enum', enum: ParentType, default: ParentType.TASK })
  parent_type: ParentType;

  @ApiProperty({ description: 'Link ID based on parent type', required: false })
  @Column({ type: 'varchar', length: 255, nullable: true })
  link_id?: string;

  @ApiProperty({ description: 'User ID who created the comment' })
  @Column({ type: 'bigint' })
  user_id: number;

  @ApiProperty({ description: 'Email of user who created the comment' })
  @Column({ type: 'varchar', length: 255 })
  user_email: string;

  @ApiProperty({ description: 'Type of comment', enum: CommentType })
  @Column({ type: 'enum', enum: CommentType, default: CommentType.USER })
  comment_type: CommentType;

  @ApiProperty({ description: 'Whether the comment is pinned' })
  @Column({ type: 'boolean', default: false })
  is_pinned: boolean;

  @ApiProperty({ description: 'Creation timestamp' })
  @CreateDateColumn()
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  @UpdateDateColumn()
  updated_at: Date;

  @ApiProperty({ description: 'Soft delete timestamp', required: false })
  @DeleteDateColumn()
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
  @Column({ type: 'json', nullable: true })
  attachments?: Array<{
    url: string;
    filename: string;
    size: number;
    contentType: string;
  }>;

  @ApiProperty({
    description:
      'Tags for categorizing and filtering comments (e.g., ["payment", "check-in", "check-out"])',
    required: false,
    type: [String],
    example: ['payment', 'check-in'],
  })
  @Column({ type: 'json', nullable: true })
  tags?: string[];
}
