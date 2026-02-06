import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';
import { Task } from '../../tasks/entities/task.entity';
import { RequirementsTemplate } from './requirements-template.entity';
import { RequirementFulfillment } from './requirement-fulfillment.entity';
@Entity('task_requirements')
export class TaskRequirements {
  @ApiProperty({ description: 'Unique identifier for the task requirements' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: 'Task ID this requirements instance belongs to' })
  @Column({ type: 'int', unique: true })
  task_id: number;

  @ApiProperty({ description: 'Requirements template ID being used' })
  @Column({ type: 'int' })
  requirements_template_id: number;

  @ApiProperty({
    description: 'Whether all required items are completed',
    default: false,
  })
  @Column({ type: 'boolean', default: false })
  all_completed: boolean;

  @ApiProperty({
    description: 'Percentage of requirements completed',
    default: 0,
  })
  @Column({ type: 'decimal', precision: 5, scale: 2, default: 0.0 })
  completion_percentage: number;

  @ApiProperty({ description: 'Creation timestamp' })
  @CreateDateColumn()
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  @UpdateDateColumn()
  updated_at: Date;

  @ApiProperty({
    description: 'Task this requirements instance belongs to',
    type: () => Task,
  })
  @ManyToOne(() => Task, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'task_id' })
  task: Task;

  @ApiProperty({
    description: 'Requirements template being used',
    type: () => RequirementsTemplate,
  })
  @ManyToOne(() => RequirementsTemplate, { eager: true })
  @JoinColumn({ name: 'requirements_template_id' })
  template: RequirementsTemplate;

  @ApiProperty({
    description: 'Individual requirement fulfillments',
    type: () => [RequirementFulfillment],
  })
  @OneToMany(
    () => RequirementFulfillment,
    (fulfillment) => fulfillment.task_requirements,
    {
      cascade: true,
      eager: true,
    },
  )
  fulfillments: RequirementFulfillment[];
}
