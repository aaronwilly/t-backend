import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('fspPricingMelted')
export class StayRates {
  // Primary key based on date_multiunit_id_los
  @PrimaryColumn()
  id: string;

  @Column()
  property_id: string;

  @Column({ type: 'date' })
  start_date: Date;

  @Column()
  los: number;

  // Only include columns that actually exist in the database
  @Column({ type: 'decimal', nullable: true })
  price: number;
}
