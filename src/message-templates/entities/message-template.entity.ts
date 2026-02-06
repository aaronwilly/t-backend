import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';

@Entity('message_template')
export class MessageTemplate {
  @ApiProperty({ description: 'Unique identifier for the message template' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: 'Template name', example: 'Welcome Message' })
  @Column({ type: 'varchar', length: 200 })
  template_name: string;

  @ApiProperty({
    description: 'Message subject',
    example: 'Welcome to your stay',
  })
  @Column({ type: 'varchar', length: 255 })
  subject: string;

  @ApiProperty({
    description: 'Message content',
    example: 'Thank you for choosing us...',
  })
  @Column({ type: 'text' })
  message: string;

  @ApiProperty({ description: 'Whether to send as SMS', example: 1 })
  @Column({ type: 'tinyint' })
  send_as_sms: number;

  @ApiProperty({ description: 'Message category', example: 'welcome' })
  @Column({ type: 'varchar', length: 100 })
  message_category: string;

  @ApiProperty({ description: 'Message type', example: 'automated' })
  @Column({ type: 'varchar', length: 100 })
  message_type: string;

  @ApiProperty({
    description: 'List of multi-unit IDs (comma-separated or JSON array)',
    example: '4020814,4020815',
  })
  @Column({ type: 'text', nullable: true })
  multiunit_ids: string;
}
