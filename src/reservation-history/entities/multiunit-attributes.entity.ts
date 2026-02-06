import { Entity, Column, PrimaryColumn, OneToMany } from 'typeorm';

@Entity('multiunit_attributes')
export class MultiunitAttributes {
  @PrimaryColumn({ name: 'multiunit_id' })
  multiunit_id: string;

  @Column({ nullable: true })
  name: string;

  @Column({ nullable: true })
  address: string;

  @Column({ nullable: true })
  city: string;

  @Column({ nullable: true })
  state: string;

  @Column({ nullable: true })
  country: string;

  @OneToMany('BookedRates', 'multiunitAttributes')
  bookedRates: any[];
}
