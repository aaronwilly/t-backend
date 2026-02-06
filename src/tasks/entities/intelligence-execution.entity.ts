import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
} from 'typeorm';

export enum ExecutionStatus {
  SUCCESS = 'success',
  FAILED = 'failed',
  PARTIAL = 'partial',
}

@Entity('task_intelligence_executions')
export class IntelligenceExecution {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  trigger_id: number;

  @Column({ type: 'json', nullable: true })
  trigger_data: any;

  @Column({ type: 'boolean', default: false })
  conditions_met: boolean;

  @Column({ type: 'json', nullable: true })
  tasks_created: any;

  @Column({
    type: 'enum',
    enum: ExecutionStatus,
    default: ExecutionStatus.SUCCESS,
  })
  execution_status: ExecutionStatus;

  @Column({ type: 'text', nullable: true })
  error_message: string;

  @CreateDateColumn()
  executed_at: Date;
}
