import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum ScheduleType {
  DAILY = 'daily',
  HOURLY = 'hourly',
  EVERY_5_MINUTES = 'every_5_minutes',
  CUSTOM_CRON = 'custom_cron',
}

export enum AutomationLogStatus {
  SUCCESS = 'success',
  PARTIAL_SUCCESS = 'partial_success',
  ERROR = 'error',
}

/**
 * Criteria interface for task matching
 */
export interface TaskAutomationCriteria {
  category?: string;
  subcategory?: string;
  tags_contains?: string[]; // Task must have ALL these tags
  tags_contains_any?: string[]; // Task must have ANY of these tags
  priority?: string;
  priority_not?: string;
  status?: string;
  status_not_in?: string[];
  engagement_status?: string;
  due_date_days_past?: number; // Due date is more than X days in the past
  due_date_hours_past?: number; // Due date is more than X hours in the past
  due_date_days_future?: number; // Due date is within X days in the future
  updated_at_days_past?: number; // Last update was more than X days ago
  task_parent?: string;
  assigned_user_id?: string;
}

/**
 * Actions interface for task updates
 */
export interface TaskAutomationActions {
  update_status?: string;
  update_priority?: string;
  update_engagement_status?: string;
  add_tags?: string[];
  remove_tags?: string[];
  add_comment?: string;
  update_assigned_user?: string;
}

@Entity('task_automation_rules')
export class TaskAutomationRule {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description?: string;

  @Column({ type: 'boolean', default: true })
  is_active: boolean;

  @Column({ type: 'json' })
  criteria: TaskAutomationCriteria;

  @Column({ type: 'json' })
  actions: TaskAutomationActions;

  @Column({ type: 'enum', enum: ScheduleType, default: ScheduleType.DAILY })
  schedule_type: ScheduleType;

  @Column({ type: 'varchar', length: 100, nullable: true })
  custom_cron?: string;

  @Column({ type: 'datetime', nullable: true })
  last_run_at?: Date;

  @Column({ type: 'int', default: 0 })
  last_run_matched_count: number;

  @Column({ type: 'int', default: 0 })
  last_run_updated_count: number;

  @Column({ type: 'int', default: 0 })
  total_runs: number;

  @Column({ type: 'int', default: 0 })
  total_tasks_updated: number;

  @Column({ type: 'text', nullable: true })
  last_error?: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  created_by?: string;

  @CreateDateColumn()
  created_at: Date;

  @UpdateDateColumn()
  updated_at: Date;
}

@Entity('task_automation_logs')
export class TaskAutomationLog {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  rule_id: number;

  @Column({ type: 'varchar', length: 255 })
  rule_name: string;

  @CreateDateColumn()
  execution_time: Date;

  @Column({ type: 'int', default: 0 })
  matched_count: number;

  @Column({ type: 'int', default: 0 })
  updated_count: number;

  @Column({
    type: 'enum',
    enum: AutomationLogStatus,
    default: AutomationLogStatus.SUCCESS,
  })
  status: AutomationLogStatus;

  @Column({ type: 'text', nullable: true })
  error_message?: string;

  @Column({ type: 'int', nullable: true })
  execution_duration_ms?: number;

  @Column({ type: 'json', nullable: true })
  updated_task_ids?: number[];
}
