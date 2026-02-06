import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

@Entity('fcm_tokens')
@Index(['user_id'])
@Index(['token'], { unique: true })
export class FcmToken {
  @ApiProperty({ description: 'Unique identifier for the FCM token' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: 'User ID (MongoDB ObjectId as string)' })
  @Column({ type: 'varchar', length: 255 })
  user_id: string;

  @ApiProperty({ description: 'FCM/Expo Push Token' })
  @Column({ type: 'text' })
  token: string;

  @ApiProperty({ description: 'Platform (ios, android, web)' })
  @Column({ type: 'varchar', length: 50 })
  platform: string;

  @ApiProperty({ description: 'Device identifier', required: false })
  @Column({ type: 'varchar', length: 255, nullable: true })
  device_id?: string;

  @ApiProperty({ description: 'Device name', required: false })
  @Column({ type: 'varchar', length: 255, nullable: true })
  device_name?: string;

  @ApiProperty({ description: 'OS version', required: false })
  @Column({ type: 'varchar', length: 50, nullable: true })
  os_version?: string;

  @ApiProperty({ description: 'App version', required: false })
  @Column({ type: 'varchar', length: 50, nullable: true })
  app_version?: string;

  @ApiProperty({ description: 'Whether the token is active' })
  @Column({ type: 'boolean', default: true })
  is_active: boolean;

  @ApiProperty({ description: 'Last used timestamp', required: false })
  @Column({ type: 'datetime', nullable: true })
  last_used_at?: Date;

  @ApiProperty({ description: 'Creation timestamp' })
  @CreateDateColumn()
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  @UpdateDateColumn()
  updated_at: Date;
}
