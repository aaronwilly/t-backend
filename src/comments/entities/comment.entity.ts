import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  OneToMany,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';
import { CommentAttachment } from './comment-attachment.entity';

export enum CommentType {
  USER = 'user',
  ZENDESK_INTERNAL = 'zendesk_internal',
  ZENDESK_PUBLIC = 'zendesk_public',
  SYSTEM = 'system',
}

@Entity('comments')
export class Comment {
  @ApiProperty({ description: 'Unique identifier for the comment' })
  @PrimaryGeneratedColumn('increment', { type: 'bigint' })
  id: number;

  @ApiProperty({ description: 'Comment content' })
  @Column({ type: 'text' })
  content: string;

  @ApiProperty({
    description: 'Optional reservation ID for linked comments',
    required: false,
  })
  @Column({ type: 'varchar', length: 255, nullable: true })
  reservation_id?: string;

  @ApiProperty({ description: 'User ID who created the comment' })
  @Column({ type: 'bigint' })
  user_id: number;

  @ApiProperty({ description: 'Email of user who created the comment' })
  @Column({ type: 'varchar', length: 255 })
  user_email: string;

  @ApiProperty({
    description: 'Name of user who created the comment',
    required: false,
  })
  @Column({ type: 'varchar', length: 255, nullable: true })
  user_name?: string;

  @ApiProperty({ description: 'Type of comment', enum: CommentType })
  @Column({ type: 'enum', enum: CommentType, default: CommentType.USER })
  comment_type: CommentType;

  @ApiProperty({ description: 'Associated Zendesk ticket ID', required: false })
  @Column({ type: 'varchar', length: 255, nullable: true })
  zendesk_ticket_id?: string;

  @ApiProperty({
    description: 'Zendesk comment ID for synced comments',
    required: false,
  })
  @Column({ type: 'varchar', length: 255, nullable: true })
  zendesk_comment_id?: string;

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
    description: 'Comment attachments',
    type: () => [CommentAttachment],
    required: false,
  })
  @OneToMany(() => CommentAttachment, (attachment) => attachment.comment, {
    cascade: true,
  })
  attachments?: CommentAttachment[];
}
