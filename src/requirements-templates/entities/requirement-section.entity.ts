import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';
import { RequirementsTemplate } from './requirements-template.entity';
import { RequirementItem } from './requirement-item.entity';

@Entity('requirement_sections')
export class RequirementSection {
  @ApiProperty({ description: 'Unique identifier for the requirement section' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({
    description: 'Requirements template ID this section belongs to',
  })
  @Column({ type: 'int' })
  requirements_template_id: number;

  @ApiProperty({ description: 'Section name' })
  @Column({ type: 'varchar', length: 255 })
  name: string;

  @ApiProperty({ description: 'Section description', required: false })
  @Column({ type: 'text', nullable: true })
  description?: string;

  @ApiProperty({ description: 'Display order of this section' })
  @Column({ type: 'int' })
  order_index: number;

  @ApiProperty({ description: 'Creation timestamp' })
  @CreateDateColumn()
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  @UpdateDateColumn()
  updated_at: Date;

  @ApiProperty({
    description: 'Requirements template this section belongs to',
    type: () => RequirementsTemplate,
  })
  @ManyToOne(() => RequirementsTemplate, (template) => template.sections, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'requirements_template_id' })
  requirements_template: RequirementsTemplate;

  @ApiProperty({
    description: 'Requirement items in this section',
    type: () => [RequirementItem],
  })
  @OneToMany(() => RequirementItem, (item) => item.section, {
    cascade: true,
    eager: true,
  })
  items: RequirementItem[];
}
