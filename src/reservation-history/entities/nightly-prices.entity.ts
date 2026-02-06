import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

@Entity('nightly_prices')
export class NightlyPrices {
  @PrimaryGeneratedColumn({ name: 'id_nightly_prices' })
  idNightlyPrices: number;

  @Column({ nullable: true })
  id_booked_rates: number;

  @Column({ nullable: true, type: 'decimal', precision: 10, scale: 2 })
  price: number;

  @Column({ nullable: true })
  date: Date;

  @Column({ nullable: true, type: 'float' })
  monthly_price: number;

  @Column({ nullable: true, type: 'float' })
  vacancy_city: number;

  @Column({ nullable: true, type: 'float' })
  vacancy_diff_integral: number;

  @Column({ nullable: true, type: 'float' })
  vacancy_diff_derivative: number;

  @Column({ nullable: true, type: 'float' })
  vacancy_diff_average: number;

  @ManyToOne('BookedRates', 'nightlyPrices')
  @JoinColumn({ name: 'id_booked_rates' })
  bookedRate: any;
}
