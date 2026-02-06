import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';
import { Comment } from './comment.entity';

@Entity('comment_attachments')
export class CommentAttachment {
  @ApiProperty({ description: 'Unique identifier for the attachment' })
  @PrimaryGeneratedColumn('increment', { type: 'bigint' })
  id: number;

  @ApiProperty({ description: 'Associated comment ID' })
  @Column({ type: 'bigint' })
  comment_id: number;

  @ApiProperty({ description: 'Original file name' })
  @Column({ type: 'varchar', length: 255 })
  file_name: string;

  @ApiProperty({ description: 'File storage path' })
  @Column({ type: 'varchar', length: 500 })
  file_path: string;

  @ApiProperty({ description: 'File size in bytes' })
  @Column({ type: 'int' })
  file_size: number;

  @ApiProperty({ description: 'MIME type of the file' })
  @Column({ type: 'varchar', length: 100 })
  mime_type: string;

  @ApiProperty({ description: 'User ID who uploaded the file' })
  @Column({ type: 'bigint' })
  uploaded_by: number;

  @ApiProperty({ description: 'Upload timestamp' })
  @CreateDateColumn()
  created_at: Date;

  @ApiProperty({ description: 'Associated comment', type: () => Comment })
  @ManyToOne(() => Comment, (comment) => comment.attachments, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'comment_id' })
  comment: Comment;
}
