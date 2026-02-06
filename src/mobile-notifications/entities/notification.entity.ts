import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

export enum NotificationType {
  TASK_ASSIGNED = 'task_assigned',
  TASK_UPDATED = 'task_updated',
  TASK_COMPLETED = 'task_completed',
  COMMENT_ADDED = 'comment_added',
  GENERAL = 'general',
}

@Entity('notifications')
@Index(['user_id', 'read'])
@Index(['user_id', 'created_at'])
@Index(['type'])
export class PushNotification {
  @ApiProperty({ description: 'Unique identifier for the notification' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: 'User ID (MongoDB ObjectId as string)' })
  @Column({ type: 'varchar', length: 255 })
  user_id: string;

  @ApiProperty({ description: 'Notification title' })
  @Column({ type: 'varchar', length: 255 })
  title: string;

  @ApiProperty({ description: 'Notification body/message' })
  @Column({ type: 'text' })
  body: string;

  @ApiProperty({
    description: 'Notification type',
    enum: NotificationType,
  })
  @Column({
    type: 'enum',
    enum: NotificationType,
    default: NotificationType.GENERAL,
  })
  type: NotificationType;

  @ApiProperty({
    description: 'Additional data (task ID, etc.)',
    required: false,
  })
  @Column({ type: 'json', nullable: true })
  data?: Record<string, any>;

  @ApiProperty({ description: 'Whether the notification has been read' })
  @Column({ type: 'boolean', default: false })
  read: boolean;

  @ApiProperty({
    description: 'When the notification was read',
    required: false,
  })
  @Column({ type: 'datetime', nullable: true })
  read_at?: Date;

  @ApiProperty({ description: 'Whether the notification was sent via push' })
  @Column({ type: 'boolean', default: false })
  sent_push: boolean;

  @ApiProperty({
    description: 'Push notification status/receipt ID',
    required: false,
  })
  @Column({ type: 'text', nullable: true })
  push_receipt?: string;

  @ApiProperty({ description: 'Creation timestamp' })
  @CreateDateColumn()
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  @UpdateDateColumn()
  updated_at: Date;
}
