import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
} from 'typeorm';

export enum TriggerActionType {
  CREATE_WORKFLOW = 'create_workflow',
  CREATE_SINGLE_TASK = 'create_single_task',
  SEND_NOTIFICATION = 'send_notification',
  UPDATE_RESERVATION = 'update_reservation',
}

export enum TimingOffsetUnit {
  MINUTES = 'minutes',
  HOURS = 'hours',
  DAYS = 'days',
  WEEKS = 'weeks',
}

export enum TimingRelativeTo {
  IMMEDIATELY = 'immediately',
  BEFORE_CHECKIN = 'before_checkin',
  AFTER_CHECKIN = 'after_checkin',
  BEFORE_CHECKOUT = 'before_checkout',
  AFTER_CHECKOUT = 'after_checkout',
  TRIGGER_TIME = 'trigger_time',
}

@Entity('task_intelligence_trigger_actions')
export class IntelligenceTriggerAction {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  trigger_id: number;

  @Column({
    type: 'enum',
    enum: TriggerActionType,
    default: TriggerActionType.CREATE_WORKFLOW,
  })
  action_type: TriggerActionType;

  @Column({ type: 'int', nullable: true })
  workflow_id: number;

  @Column({ type: 'json', nullable: true })
  task_config: any;

  @Column({ type: 'int', nullable: true })
  timing_offset_value: number;

  @Column({ type: 'enum', enum: TimingOffsetUnit, nullable: true })
  timing_offset_unit: TimingOffsetUnit;

  @Column({
    type: 'enum',
    enum: TimingRelativeTo,
    default: TimingRelativeTo.IMMEDIATELY,
  })
  timing_relative_to: TimingRelativeTo;

  @Column({ type: 'int', default: 0 })
  action_order: number;

  @CreateDateColumn()
  created_at: Date;
}
