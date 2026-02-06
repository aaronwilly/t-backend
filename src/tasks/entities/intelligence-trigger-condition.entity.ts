import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
} from 'typeorm';

export enum ConditionOperator {
  EQUALS = '=',
  NOT_EQUALS = '!=',
  GREATER_THAN = '>',
  LESS_THAN = '<',
  GREATER_THAN_OR_EQUAL = '>=',
  LESS_THAN_OR_EQUAL = '<=',
  IN = 'in',
  NOT_IN = 'not_in',
  CONTAINS = 'contains',
  NOT_CONTAINS = 'not_contains',
  BETWEEN = 'between',
}

@Entity('task_intelligence_trigger_conditions')
export class IntelligenceTriggerCondition {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  trigger_id: number;

  @Column({ type: 'varchar', length: 255 })
  field_name: string;

  @Column({ type: 'enum', enum: ConditionOperator })
  operator: ConditionOperator;

  @Column({ type: 'varchar', length: 500, nullable: true })
  value_text: string;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  value_number: number;

  @Column({ type: 'json', nullable: true })
  value_json: any;

  @Column({ type: 'int', default: 0 })
  condition_order: number;

  @CreateDateColumn()
  created_at: Date;
}
