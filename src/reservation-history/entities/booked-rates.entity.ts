import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  OneToMany,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

@Entity('booked_rates')
export class BookedRates {
  @PrimaryGeneratedColumn({ name: 'id_booked_rates' })
  idBookedRates: number;

  @Column({ nullable: true })
  multiunit_id: string;

  @Column({ nullable: true })
  reservation_id: string;

  @OneToMany('NightlyPrices', 'bookedRate')
  nightlyPrices: any[];

  @OneToMany('Summary', 'bookedRate')
  summaries: any[];

  @ManyToOne('MultiunitAttributes', 'bookedRates')
  @JoinColumn({ name: 'multiunit_id', referencedColumnName: 'multiunit_id' })
  multiunitAttributes: any;
}
