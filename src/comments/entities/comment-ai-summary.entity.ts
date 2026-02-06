import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

@Entity('comment_ai_summaries')
export class CommentAiSummary {
  @ApiProperty({ description: 'Unique identifier for the AI summary' })
  @PrimaryGeneratedColumn('increment', { type: 'bigint' })
  id: number;

  @ApiProperty({
    description: 'Optional reservation ID for reservation-specific summaries',
    required: false,
  })
  @Column({ type: 'varchar', length: 255, nullable: true })
  reservation_id?: string;

  @ApiProperty({
    description: 'Optional user ID for user-specific summaries',
    required: false,
  })
  @Column({ type: 'bigint', nullable: true })
  user_id?: number;

  @ApiProperty({ description: 'AI-generated summary content' })
  @Column({ type: 'text' })
  summary_content: string;

  @ApiProperty({ description: 'Number of comments included in summary' })
  @Column({ type: 'int', default: 0 })
  comment_count: number;

  @ApiProperty({
    description: 'Start date of comments included',
    required: false,
  })
  @Column({ type: 'datetime', nullable: true })
  date_range_start?: Date;

  @ApiProperty({
    description: 'End date of comments included',
    required: false,
  })
  @Column({ type: 'datetime', nullable: true })
  date_range_end?: Date;

  @ApiProperty({
    description: 'Comment types included in summary',
    required: false,
  })
  @Column({ type: 'json', nullable: true })
  include_types?: string[];

  @ApiProperty({ description: 'Additional summary metadata', required: false })
  @Column({ type: 'json', nullable: true })
  metadata?: Record<string, any>;

  @ApiProperty({ description: 'Summary creation timestamp' })
  @CreateDateColumn()
  created_at: Date;

  @ApiProperty({ description: 'Cache expiration timestamp' })
  @Column({ type: 'datetime' })
  expires_at: Date;
}
