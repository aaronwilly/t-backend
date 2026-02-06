import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  OneToOne,
  JoinColumn,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';
import { TaskView } from './task-view.entity';

@Entity('task_pages')
export class TaskPage {
  @ApiProperty({ description: 'Unique identifier for the page' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: 'Page name' })
  @Column({ type: 'varchar', length: 255 })
  name: string;

  @ApiProperty({ description: 'Page description' })
  @Column({ type: 'text', nullable: true })
  description?: string;

  @ApiProperty({ description: 'Page icon for UI' })
  @Column({ type: 'varchar', length: 100, nullable: true })
  icon?: string;

  @ApiProperty({ description: 'Page color for UI' })
  @Column({ type: 'varchar', length: 7, nullable: true })
  color?: string;

  @ApiProperty({ description: 'Default view ID for this page' })
  @Column({ type: 'int', nullable: true })
  default_view_id?: number;

  @OneToOne(() => TaskView, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'default_view_id' })
  default_view?: TaskView;

  @ApiProperty({ description: 'Display order for page navigation' })
  @Column({ type: 'int', default: 0 })
  display_order: number;

  @OneToMany(() => TaskView, (view) => view.page)
  views?: TaskView[];

  @ApiProperty({ description: 'Creation timestamp' })
  @CreateDateColumn()
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  @UpdateDateColumn()
  updated_at: Date;
}
