import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

export enum TaskPriority {
  URGENT = 'urgent',
  HIGH = 'high',
  MEDIUM = 'medium',
  LOW = 'low',
  WATCH = 'watch',
}

export enum TaskCategory {
  HOUSEKEEPING = 'housekeeping',
  MAINTENANCE = 'maintenance',
  GUEST_SATISFACTION = 'guest_satisfaction',
  QUICK_ALERT = 'quick_alert',
  GENERAL = 'general',
}

// Task status values (stored as strings in DB)
export enum TaskStatus {
  TODO = 'todo',
  PENDING = 'pending',
  IN_PROGRESS = 'in_progress',
  UNDER_REVIEW = 'under_review',
  COMPLETED = 'completed',
  DONE = 'done',
  SNOOZED = 'snoozed',
}

export enum TaskParent {
  COMPANY = 'company',
  RESERVATION = 'reservation',
  MULTIUNIT = 'multiunit',
  BUILDING = 'building',
  CITY = 'city',
  INTERNAL_NAME = 'internal_name',
}

export enum EngagementStatus {
  CONFIRMED = 'confirmed',
  SNOOZED = 'snoozed',
  AVOIDED = 'avoided',
  UNCONFIRMED = 'unconfirmed',
}

export enum DateStatus {
  BEFORE_START = 'before_start',
  READY_TO_START = 'ready_to_start',
  PAST_DUE = 'past_due',
}

@Entity('tasks')
export class Task {
  @ApiProperty({ description: 'Unique identifier for the task' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: 'Task description', required: false })
  @Column({ type: 'text', nullable: true })
  description?: string;

  @ApiProperty({ description: 'Task status' })
  @Column({ type: 'varchar', length: 255, nullable: false })
  status: string;

  @ApiProperty({ description: 'Task name/title', required: false })
  @Column({ type: 'varchar', length: 255, nullable: true })
  name?: string;

  @ApiProperty({
    description:
      'Link ID (multiunit_id, building_name, city_name, reservation_id, or internal_name)',
    required: false,
  })
  @Column({ type: 'varchar', length: 255, nullable: true })
  link_id?: string;

  @ApiProperty({ description: 'Task engagement status' })
  @Column({
    type: 'varchar',
    length: 255,
    nullable: false,
    default: 'unconfirmed',
  })
  engagement_status: string;

  @ApiProperty({
    description: 'Snooze date - when task should auto-confirm',
    required: false,
  })
  @Column({ type: 'datetime', nullable: true })
  snoozed_date?: Date;

  @ApiProperty({
    description: 'Whether task is auto-generated',
    default: false,
  })
  @Column({ type: 'boolean', nullable: false, default: false })
  auto_generated: boolean;

  @ApiProperty({ description: 'Parent task type' })
  @Column({ type: 'varchar', length: 255, nullable: false })
  task_parent: string;

  @ApiProperty({ description: 'Assigned user ID', required: false })
  @Column({ type: 'varchar', length: 255, nullable: true })
  assigned_user_id?: string;

  @ApiProperty({ description: 'Task priority level', enum: TaskPriority })
  @Column({ type: 'enum', enum: TaskPriority, nullable: false })
  priority: TaskPriority;

  @ApiProperty({ description: 'Task due date', required: false })
  @Column({ type: 'datetime', nullable: true })
  due_date?: Date;

  @ApiProperty({ description: 'Task start date', required: false })
  @Column({ type: 'datetime', nullable: true })
  start_date?: Date;

  @ApiProperty({ description: 'Task category', enum: TaskCategory })
  @Column({ type: 'enum', enum: TaskCategory, nullable: false })
  category: TaskCategory;

  @ApiProperty({ description: 'Creation timestamp' })
  @CreateDateColumn()
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  @UpdateDateColumn()
  updated_at: Date;

  @ApiProperty({
    description: 'External ID for third-party integrations',
    required: false,
  })
  @Column({ type: 'varchar', length: 255, nullable: true })
  external_id?: string;

  @ApiProperty({ description: 'Task subcategory', required: false })
  @Column({ type: 'varchar', length: 255, nullable: true })
  subcategory?: string;

  @ApiProperty({ description: 'Task tags as JSON array', required: false })
  @Column({ type: 'json', nullable: true })
  tags?: any;

  @ApiProperty({
    description: 'Task embedding vector for ML/AI',
    required: false,
  })
  @Column({ type: 'json', nullable: true })
  embedding?: any;

  @ApiProperty({ description: 'Breezeway integration flag', required: false })
  @Column({ type: 'tinyint', nullable: true })
  breezeway?: number;

  @ApiProperty({
    description: 'Timestamp when embeddings were last calculated',
    required: false,
  })
  @Column({ type: 'datetime', nullable: true })
  embeddings_updated_at?: Date;

  @ApiProperty({
    description: 'Hide task if linked reservation status is not active',
    default: false,
    required: false,
  })
  @Column({ type: 'boolean', nullable: false, default: false })
  hide_if_not_active: boolean;
}
