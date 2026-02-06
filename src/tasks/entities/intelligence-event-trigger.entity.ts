import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum TriggerEvent {
  RESERVATION_CREATED = 'reservation_created',
  RESERVATION_UPDATED = 'reservation_updated',
  RESERVATION_CANCELLED = 'reservation_cancelled',
  CHECKIN_TODAY = 'checkin_today',
  CHECKOUT_TODAY = 'checkout_today',
  REVIEW_CREATED = 'review_created',
  REVIEW_NEGATIVE = 'review_negative',
  MAINTENANCE_REQUEST = 'maintenance_request',
  EMERGENCY_REPORTED = 'emergency_reported',
  TASK_OVERDUE = 'task_overdue',
  TASK_COMPLETED = 'task_completed',
  GUEST_MESSAGE_RECEIVED = 'guest_message_received',
}

@Entity('task_intelligence_event_triggers')
export class IntelligenceEventTrigger {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  @Column({ type: 'enum', enum: TriggerEvent })
  trigger_event: TriggerEvent;

  @Column({ type: 'boolean', default: true })
  is_active: boolean;

  @Column({ type: 'int', default: 0 })
  execution_count: number;

  @Column({ type: 'timestamp', nullable: true })
  last_triggered_at: Date;

  @Column({ type: 'varchar', length: 255, nullable: true })
  created_by: string;

  @CreateDateColumn()
  created_at: Date;

  @UpdateDateColumn()
  updated_at: Date;
}
