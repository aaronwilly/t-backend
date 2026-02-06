import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Unique,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';
import { TaskRequirements } from './task-requirements.entity';
import { RequirementItem } from './requirement-item.entity';

@Entity('requirement_fulfillments')
@Unique(['task_requirements_id', 'requirement_item_id'])
export class RequirementFulfillment {
  @ApiProperty({
    description: 'Unique identifier for the requirement fulfillment',
  })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({
    description: 'Task requirements ID this fulfillment belongs to',
  })
  @Column({ type: 'int' })
  task_requirements_id: number;

  @ApiProperty({ description: 'Requirement item ID being fulfilled' })
  @Column({ type: 'int' })
  requirement_item_id: number;

  @ApiProperty({
    description: 'The actual value provided (boolean, string, number, etc.)',
    required: false,
  })
  @Column({
    type: 'text',
    nullable: true,
    transformer: {
      to: (value: any) => {
        if (value === null || value === undefined) return null;
        return JSON.stringify(value);
      },
      from: (value: string) => {
        if (!value) return null;
        try {
          return JSON.parse(value);
        } catch {
          // If parsing fails, return the raw value
          return value;
        }
      },
    },
  })
  value?: any;

  @ApiProperty({
    description: 'Array of attachment URLs for photo requirements',
    required: false,
  })
  @Column({
    type: 'json',
    nullable: true,
  })
  attachment_urls?: string[];

  @ApiProperty({
    description: 'Whether this requirement is completed',
    default: false,
  })
  @Column({ type: 'boolean', default: false })
  completed: boolean;

  @ApiProperty({
    description: 'When this requirement was completed',
    required: false,
  })
  @Column({ type: 'datetime', nullable: true })
  completed_at?: Date;

  @ApiProperty({
    description: 'User ID who completed this requirement',
    required: false,
  })
  @Column({ type: 'varchar', length: 255, nullable: true })
  completed_by?: string;

  @ApiProperty({ description: 'Creation timestamp' })
  @CreateDateColumn()
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  @UpdateDateColumn()
  updated_at: Date;

  @ApiProperty({
    description: 'Task requirements this fulfillment belongs to',
    type: () => TaskRequirements,
  })
  @ManyToOne(() => TaskRequirements, (taskReqs) => taskReqs.fulfillments, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'task_requirements_id' })
  task_requirements: TaskRequirements;

  @ApiProperty({
    description: 'Requirement item being fulfilled',
    type: () => RequirementItem,
  })
  @ManyToOne(() => RequirementItem, { eager: true })
  @JoinColumn({ name: 'requirement_item_id' })
  requirement_item: RequirementItem;
}
