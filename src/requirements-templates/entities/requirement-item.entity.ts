import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';
import { RequirementSection } from './requirement-section.entity';

export enum RequirementItemType {
  CHECKLIST = 'checklist',
  PHOTO = 'photo',
  COUNT = 'count',
  TEXT = 'text',
  YES_NO = 'yes_no',
  RATING = 'rating',
}

@Entity('requirement_items')
export class RequirementItem {
  @ApiProperty({ description: 'Unique identifier for the requirement item' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: 'Section ID this item belongs to' })
  @Column({ type: 'int' })
  section_id: number;

  @ApiProperty({
    description: 'Type of requirement item',
    enum: RequirementItemType,
  })
  @Column({ type: 'enum', enum: RequirementItemType })
  type: RequirementItemType;

  @ApiProperty({ description: 'Item label/title' })
  @Column({ type: 'varchar', length: 255 })
  label: string;

  @ApiProperty({ description: 'Item description', required: false })
  @Column({ type: 'text', nullable: true })
  description?: string;

  @ApiProperty({
    description: 'Whether this item is required for completion',
    default: false,
  })
  @Column({ type: 'boolean', default: false })
  required: boolean;

  @ApiProperty({ description: 'Display order of this item within the section' })
  @Column({ type: 'int' })
  order_index: number;

  @ApiProperty({
    description: 'Placeholder text for text inputs',
    required: false,
  })
  @Column({ type: 'varchar', length: 255, nullable: true })
  placeholder?: string;

  @ApiProperty({
    description: 'Minimum value for count/rating items',
    required: false,
  })
  @Column({ type: 'int', nullable: true })
  min_value?: number;

  @ApiProperty({
    description: 'Maximum value for count/rating items',
    required: false,
  })
  @Column({ type: 'int', nullable: true })
  max_value?: number;

  @ApiProperty({ description: 'Additional options as JSON', required: false })
  @Column({ type: 'json', nullable: true })
  options?: any;

  @ApiProperty({ description: 'Creation timestamp' })
  @CreateDateColumn()
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  @UpdateDateColumn()
  updated_at: Date;

  @ApiProperty({
    description: 'Section this item belongs to',
    type: () => RequirementSection,
  })
  @ManyToOne(() => RequirementSection, (section) => section.items, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'section_id' })
  section: RequirementSection;
}
