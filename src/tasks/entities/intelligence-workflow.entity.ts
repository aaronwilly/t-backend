import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum WorkflowCategory {
  GROUND_OPS = 'ground_ops',
  GUEST_SERVICES = 'guest_services',
  MAINTENANCE = 'maintenance',
  HOUSEKEEPING = 'housekeeping',
  ADMIN = 'admin',
  REVIEW_MANAGEMENT = 'review_management',
  EMERGENCY = 'emergency',
}

@Entity('task_intelligence_workflows')
export class IntelligenceWorkflow {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  @Column({
    type: 'enum',
    enum: WorkflowCategory,
    default: WorkflowCategory.GROUND_OPS,
  })
  category: WorkflowCategory;

  @Column({ type: 'varchar', length: 50, nullable: true })
  icon: string;

  @Column({ type: 'boolean', default: true })
  is_active: boolean;

  @Column({ type: 'int', default: 0 })
  usage_count: number;

  @Column({ type: 'varchar', length: 255, nullable: true })
  created_by: string;

  @CreateDateColumn()
  created_at: Date;

  @UpdateDateColumn()
  updated_at: Date;
}
