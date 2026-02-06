import {
  Entity,
  PrimaryColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

@Entity('reviews')
export class Review {
  @ApiProperty({ description: 'Reservation ID' })
  @PrimaryColumn({ type: 'varchar', length: 45 })
  reservation_id: string;

  @ApiProperty({ description: 'Review body content' })
  @Column({ type: 'text', nullable: true })
  body: string;

  @ApiProperty({ description: 'Private feedback content' })
  @Column({ type: 'text', nullable: true })
  private_feedback: string;

  @ApiProperty({ description: 'Review title' })
  @Column({ type: 'varchar', length: 245, nullable: true })
  title: string;

  @ApiProperty({ description: 'Overall rating' })
  @Column({ type: 'float', nullable: true })
  overall: number;

  @ApiProperty({
    description:
      'Normalized ratings field - overall/2 for Booking.com, overall for others',
  })
  @Column({ type: 'decimal', precision: 3, scale: 1, nullable: true })
  ratings: number;

  @ApiProperty({ description: 'Communication rating' })
  @Column({ type: 'float', nullable: true })
  communication: number;

  @ApiProperty({ description: 'Room cleanliness rating' })
  @Column({ type: 'float', nullable: true })
  roomCleanliness: number;

  @ApiProperty({ description: 'Value rating' })
  @Column({ type: 'float', nullable: true })
  value: number;

  @ApiProperty({ description: 'Location rating' })
  @Column({ type: 'float', nullable: true })
  location: number;

  @ApiProperty({ description: 'Facilities rating' })
  @Column({ type: 'float', nullable: true })
  facilities: number;

  @ApiProperty({ description: 'Check-in rating' })
  @Column({ type: 'float', nullable: true })
  checkin: number;

  @ApiProperty({ description: 'Accuracy rating' })
  @Column({ type: 'float', nullable: true })
  accuracy: number;

  @ApiProperty({ description: 'Review tags' })
  @Column({ type: 'text', nullable: true })
  tags: string;

  @ApiProperty({ description: 'Creation timestamp' })
  @CreateDateColumn({ type: 'timestamp' })
  createdDateTime: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  @UpdateDateColumn({ type: 'timestamp' })
  LastUpdatedDateTime: Date;

  @ApiProperty({ description: 'Whether review is published' })
  @Column({ type: 'tinyint', default: 0 })
  is_published: number;

  @ApiProperty({ description: 'Whether review has been responded to' })
  @Column({ type: 'tinyint', default: 0 })
  responded: number;

  @ApiProperty({ description: 'Thread ID' })
  @Column({ type: 'int', nullable: true })
  thread_id: number;

  @ApiProperty({ description: 'Whether review is expired' })
  @Column({ type: 'tinyint', default: 0 })
  is_expired: number;

  @ApiProperty({ description: 'Host to guest review flag' })
  @Column({ type: 'tinyint', default: 0 })
  host_to_guest_review: number;

  @ApiProperty({ description: 'Host to guest review date' })
  @Column({ type: 'datetime', nullable: true })
  host_to_guest_review_date: Date;
}
