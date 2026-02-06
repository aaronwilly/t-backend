import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

export enum ClaimStatus {
  OPEN = 'Open',
  PENDING_REVIEW = 'Pending Review',
  UNDER_REVIEW = 'Under Review',
  ESCALATED = 'Escalated',
  RESOLVED = 'Resolved',
}

@Entity('guest_claims')
export class GuestClaim {
  @ApiProperty({ description: 'Unique identifier for the claim' })
  @PrimaryGeneratedColumn()
  claim_id: number;

  @ApiProperty({ description: 'Date when the claim was created' })
  @CreateDateColumn()
  created_date: Date;

  @ApiProperty({ description: 'Reservation ID associated with the claim' })
  @Column({ type: 'varchar', length: 255 })
  reservation_id: string;

  @ApiProperty({ description: 'Claim amount' })
  @Column({ type: 'decimal', precision: 10, scale: 2 })
  amount: number;

  @ApiProperty({ description: 'Reason for the claim' })
  @Column({ type: 'text' })
  reason: string;

  @ApiProperty({ description: 'Attached files or documents', required: false })
  @Column({ type: 'text', nullable: true })
  attached: string;

  @ApiProperty({ description: 'Expected resolution date', required: false })
  @Column({ type: 'date', nullable: true })
  expected_date: Date;

  @ApiProperty({
    description: 'Current status of the claim',
    enum: ClaimStatus,
  })
  @Column({ type: 'enum', enum: ClaimStatus, default: ClaimStatus.OPEN })
  status: ClaimStatus;

  @ApiProperty({ description: 'Last updated timestamp' })
  @UpdateDateColumn()
  updated_at: Date;
}
