import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

@Entity('feedback')
export class Feedback {
  @ApiProperty({ description: 'Unique identifier for the feedback' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: 'Reservation ID this feedback belongs to' })
  @Column({ type: 'bigint' })
  reservation_id: number;

  @ApiProperty({ description: 'Key fob reminder status', example: 1 })
  @Column({ type: 'int', default: 0 })
  key_fob_reminder: number;

  @ApiProperty({
    description: 'Whether there is additional feedback',
    example: 1,
  })
  @Column({ type: 'int', default: 0 })
  has_additional_feedback: number;

  @ApiProperty({ description: 'Overall stay rating (1-5)', example: 4 })
  @Column({ type: 'int', nullable: true })
  overall_stay: number;

  @ApiProperty({ description: 'Check-in experience rating (1-5)', example: 5 })
  @Column({ type: 'int', nullable: true })
  checkin: number;

  @ApiProperty({ description: 'Mattress quality rating (1-5)', example: 3 })
  @Column({ type: 'int', nullable: true })
  mattress: number;

  @ApiProperty({ description: 'Cleanliness rating (1-5)', example: 4 })
  @Column({ type: 'int', nullable: true })
  cleanliness: number;

  @ApiProperty({ description: 'Additional thoughts and comments' })
  @Column({ type: 'text', nullable: true })
  additional_thoughts: string;

  @ApiProperty({ description: 'Submission date and time' })
  @Column({ type: 'timestamp', nullable: true })
  submission_date: Date;

  @ApiProperty({ description: 'Additional thoughts summary or sentiment' })
  @Column({ type: 'varchar', length: 45, nullable: true })
  additional_thoughts_sentiment: string;
}
