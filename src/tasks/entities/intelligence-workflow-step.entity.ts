import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
} from 'typeorm';
import { TaskCategory, TaskPriority } from './task.entity';

@Entity('task_intelligence_workflow_steps')
export class IntelligenceWorkflowStep {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  workflow_id: number;

  @Column({ type: 'varchar', length: 255 })
  task_name: string;

  @Column({ type: 'text', nullable: true })
  task_description: string;

  @Column({
    type: 'enum',
    enum: TaskCategory,
    default: TaskCategory.GENERAL,
  })
  category: TaskCategory;

  @Column({ type: 'varchar', length: 255, nullable: true })
  subcategory: string;

  @Column({
    type: 'enum',
    enum: TaskPriority,
    default: TaskPriority.MEDIUM,
  })
  priority: TaskPriority;

  @Column({ type: 'int', nullable: true, comment: 'Duration in minutes' })
  estimated_duration: number;

  @Column({ type: 'json', nullable: true, comment: 'Array of tags' })
  tags: string[];

  @Column({ type: 'int', default: 0 })
  step_order: number;

  @CreateDateColumn()
  created_at: Date;
}
