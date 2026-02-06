import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

@Entity('notification_preferences')
@Index(['user_id'], { unique: true })
export class NotificationPreference {
  @ApiProperty({ description: 'Unique identifier for the preference' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: 'User ID (MongoDB ObjectId as string)' })
  @Column({ type: 'varchar', length: 255, unique: true })
  user_id: string;

  @ApiProperty({ description: 'Enable task assigned notifications' })
  @Column({ type: 'boolean', default: true })
  task_assigned: boolean;

  @ApiProperty({ description: 'Enable task updated notifications' })
  @Column({ type: 'boolean', default: true })
  task_updated: boolean;

  @ApiProperty({ description: 'Enable task completed notifications' })
  @Column({ type: 'boolean', default: true })
  task_completed: boolean;

  @ApiProperty({ description: 'Enable comment added notifications' })
  @Column({ type: 'boolean', default: true })
  comment_added: boolean;

  @ApiProperty({ description: 'Enable general notifications' })
  @Column({ type: 'boolean', default: true })
  general: boolean;

  @ApiProperty({ description: 'Enable push notifications' })
  @Column({ type: 'boolean', default: true })
  push_enabled: boolean;

  @ApiProperty({ description: 'Enable email notifications' })
  @Column({ type: 'boolean', default: true })
  email_enabled: boolean;

  @ApiProperty({
    description: 'Quiet hours start (HH:mm format)',
    required: false,
  })
  @Column({ type: 'varchar', length: 5, nullable: true })
  quiet_hours_start?: string;

  @ApiProperty({
    description: 'Quiet hours end (HH:mm format)',
    required: false,
  })
  @Column({ type: 'varchar', length: 5, nullable: true })
  quiet_hours_end?: string;

  @ApiProperty({ description: 'Creation timestamp' })
  @CreateDateColumn()
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  @UpdateDateColumn()
  updated_at: Date;
}
