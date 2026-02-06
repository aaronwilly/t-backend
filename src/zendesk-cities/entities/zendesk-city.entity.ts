import { Entity, Column, PrimaryGeneratedColumn } from 'typeorm';

@Entity('cities')
export class ZendeskCity {
  @PrimaryGeneratedColumn({ name: 'idcities' })
  idcities: number;

  @Column({ type: 'varchar', length: 45, nullable: false })
  city: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  slack_channel: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  slack_parcel_pending: string;

  @Column({ type: 'varchar', length: 45, nullable: true })
  abbreviation: string;

  @Column({ type: 'varchar', length: 45, nullable: true })
  country: string;

  @Column({ type: 'longtext', nullable: true })
  city_facts: string;

  @Column({ type: 'varchar', length: 45, nullable: true })
  timezone: string;

  @Column({ type: 'varchar', length: 45, nullable: true })
  state: string;

  @Column({ type: 'longtext', nullable: true })
  cleaner_instructions: string;

  @Column({ type: 'text', nullable: true })
  cleaner_breezeaway_ids: string;
}
