import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

@Entity('auto_messages_backup')
export class AutoMessageBackup {
  @ApiProperty({ description: 'Unique identifier for the auto message' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: 'Pivot point for timing', example: 'checkin' })
  @Column({ type: 'varchar', length: 30 })
  pivot_point: string;

  @ApiProperty({
    description: 'Time from pivot point',
    example: '2 days before',
  })
  @Column({ type: 'varchar', length: 100 })
  time_from_pivot: string;

  @ApiProperty({ description: 'Time unit', example: 'days' })
  @Column({ type: 'varchar', length: 30 })
  time_unit: string;

  @ApiProperty({ description: 'Channels', example: 'Expedia Hyatus.co' })
  @Column({ type: 'varchar', length: 255 })
  channels: string;

  @ApiProperty({
    description: 'Message subject',
    example: 'Welcome to your stay',
  })
  @Column({ type: 'varchar', length: 255 })
  subject: string;

  @ApiProperty({ description: 'Template ID reference' })
  @Column({ type: 'int' })
  template_id: number;

  @ApiProperty({ description: 'Multiunit IDs (comma-separated)' })
  @Column({ type: 'text' })
  multiunit_id: string;

  @ApiProperty({ description: 'Message status', example: 'active' })
  @Column({ type: 'varchar', length: 30 })
  status: string;

  @ApiProperty({ description: 'Message conditions (JSON)' })
  @Column({ type: 'json' })
  conditions: any;

  @ApiProperty({ description: 'Expiration date' })
  @Column({ type: 'date' })
  expiration: Date;

  @ApiProperty({ description: 'Building name' })
  @Column({ type: 'varchar', length: 45 })
  building: string;

  @ApiProperty({ description: 'Template name' })
  @Column({ type: 'varchar', length: 255 })
  template_name: string;

  @ApiProperty({ description: 'Required status' })
  @Column({ type: 'varchar', length: 45 })
  required_status: string;

  @ApiProperty({
    description: 'Include past pivot time flag',
    example: false,
  })
  @Column({ type: 'boolean', default: false })
  include_past_pivot_time: boolean;
}
