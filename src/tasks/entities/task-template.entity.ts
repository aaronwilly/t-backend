import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';
import {
  TaskParent,
  TaskPriority,
  TaskCategory,
  EngagementStatus,
} from './task.entity';

@Entity('task_templates')
export class TaskTemplate {
  @ApiProperty({ description: 'Unique identifier for the template' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: 'Template name' })
  @Column({ type: 'varchar', length: 255 })
  name: string;

  @ApiProperty({ description: 'Template description' })
  @Column({ type: 'text', nullable: true })
  description?: string;

  @ApiProperty({ description: 'Task parent type', enum: TaskParent })
  @Column({ type: 'enum', enum: TaskParent, nullable: true })
  task_parent?: TaskParent;

  @ApiProperty({ description: 'Task priority', enum: TaskPriority })
  @Column({ type: 'enum', enum: TaskPriority, nullable: true })
  priority?: TaskPriority;

  @ApiProperty({ description: 'Task category', enum: TaskCategory })
  @Column({ type: 'enum', enum: TaskCategory, nullable: true })
  category?: TaskCategory;

  @ApiProperty({ description: 'Task subcategory' })
  @Column({ type: 'varchar', length: 255, nullable: true })
  subcategory?: string;

  @ApiProperty({ description: 'Default task description template' })
  @Column({ type: 'text', nullable: true })
  task_description_template?: string;

  @ApiProperty({ description: 'Default task name template' })
  @Column({ type: 'varchar', length: 255, nullable: true })
  task_name_template?: string;

  @ApiProperty({ description: 'Default tags for this template (JSON array)' })
  @Column({ type: 'json', nullable: true })
  default_tags?: string[];

  @ApiProperty({
    description: 'Default due date offset in hours from creation',
  })
  @Column({ type: 'int', nullable: true })
  default_due_offset_hours?: number;

  @ApiProperty({
    description: 'Default start date offset in hours from creation',
  })
  @Column({ type: 'int', nullable: true })
  default_start_offset_hours?: number;

  @ApiProperty({
    description:
      'Default engagement/verification status for tasks created from this template',
    enum: EngagementStatus,
  })
  @Column({
    type: 'enum',
    enum: EngagementStatus,
    default: EngagementStatus.CONFIRMED,
  })
  default_engagement_status: EngagementStatus;

  @ApiProperty({ description: 'Number of tasks created from this template' })
  @Column({ type: 'int', default: 0 })
  usage_count: number;

  @ApiProperty({ description: 'Creation timestamp' })
  @CreateDateColumn()
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  @UpdateDateColumn()
  updated_at: Date;
}
