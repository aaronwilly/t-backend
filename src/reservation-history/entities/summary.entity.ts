import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

@Entity('summary')
export class Summary {
  @PrimaryGeneratedColumn({ name: 'id_summary' })
  idSummary: number;

  @Column({ nullable: true })
  id_booked_rates: number;

  @Column({ nullable: true, type: 'text' })
  summary_text: string;

  @Column({ nullable: true })
  created_at: Date;

  @ManyToOne('BookedRates', 'summaries')
  @JoinColumn({ name: 'id_booked_rates' })
  bookedRate: any;
}
