import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
} from 'typeorm';

export enum MetricType {
  DUPLICATE_DETECTION = 'duplicate_detection',
  PATTERN_ANALYSIS = 'pattern_analysis',
  EFFICIENCY_SCORE = 'efficiency_score',
}

@Entity('task_intelligence_ai_metrics')
export class IntelligenceAIMetric {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'enum', enum: MetricType })
  metric_type: MetricType;

  @Column({ type: 'json' })
  metric_data: any;

  @Column({ type: 'int', nullable: true })
  entity_id: number;

  @Column({ type: 'json', nullable: true })
  task_ids: any;

  @Column({ type: 'decimal', precision: 5, scale: 2, nullable: true })
  confidence_score: number;

  @CreateDateColumn()
  created_at: Date;
}
