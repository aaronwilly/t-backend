import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum InstructionType {
  ASSIGNMENT_LOGIC = 'assignment_logic',
  PRIORITY_RULES = 'priority_rules',
  CAPACITY_MANAGEMENT = 'capacity_management',
  QUALITY_CONTROL = 'quality_control',
  SCHEDULING_CONSTRAINTS = 'scheduling_constraints',
  WORKLOAD_BALANCING = 'workload_balancing',
  SPECIAL_REQUIREMENTS = 'special_requirements',
  CLEANER_INSTRUCTIONS = 'cleaner_instructions',
}

export enum InstructionPriority {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical',
}

export enum InstructionStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
  TESTING = 'testing',
  ARCHIVED = 'archived',
}

export enum InstructionScope {
  GLOBAL = 'global',
  CITY_SPECIFIC = 'city_specific',
  CLEANER_SPECIFIC = 'cleaner_specific',
  PROPERTY_TYPE = 'property_type',
}

@Entity('ai_instructions')
export class AiInstruction {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 100, nullable: false })
  title: string;

  @Column({ type: 'text', nullable: false })
  instruction: string;

  @Column({
    type: 'enum',
    enum: InstructionType,
    nullable: false,
  })
  type: InstructionType;

  @Column({
    type: 'enum',
    enum: InstructionPriority,
    default: InstructionPriority.MEDIUM,
  })
  priority: InstructionPriority;

  @Column({
    type: 'enum',
    enum: InstructionStatus,
    default: InstructionStatus.ACTIVE,
  })
  status: InstructionStatus;

  @Column({
    type: 'enum',
    enum: InstructionScope,
    default: InstructionScope.GLOBAL,
  })
  scope: InstructionScope;

  @Column({ type: 'varchar', length: 45, nullable: true })
  city: string;

  @Column({ type: 'text', nullable: true })
  conditions: string;

  @Column({ type: 'json', nullable: true })
  metadata: Record<string, any>;

  @Column({ type: 'varchar', length: 100, nullable: false })
  created_by: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  updated_by: string;

  @Column({ type: 'text', nullable: true })
  notes: string;

  @CreateDateColumn({ type: 'timestamp' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updated_at: Date;
}
