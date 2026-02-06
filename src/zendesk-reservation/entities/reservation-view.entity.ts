import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

@Entity('reservation_views')
export class ReservationView {
  @ApiProperty({ description: 'Unique identifier for the view' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: 'View name' })
  @Column({ type: 'varchar', length: 255 })
  name: string;

  @ApiProperty({ description: 'View description' })
  @Column({ type: 'text', nullable: true })
  description?: string;

  @ApiProperty({ description: 'View filters (JSON)' })
  @Column({ type: 'json' })
  filters: any[];

  @ApiProperty({ description: 'Default sort field' })
  @Column({ type: 'varchar', length: 100, nullable: true })
  default_sort_field?: string;

  @ApiProperty({ description: 'Default sort order' })
  @Column({ type: 'enum', enum: ['ASC', 'DESC'], nullable: true })
  default_sort_order?: 'ASC' | 'DESC';

  @ApiProperty({ description: 'Creation timestamp' })
  @CreateDateColumn()
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  @UpdateDateColumn()
  updated_at: Date;
}
