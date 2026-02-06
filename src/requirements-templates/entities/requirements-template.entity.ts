import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';
import { RequirementSection } from './requirement-section.entity';
import { TaskCategory } from '../../tasks/entities/task.entity';

@Entity('requirements_templates')
export class RequirementsTemplate {
  @ApiProperty({
    description: 'Unique identifier for the requirements template',
  })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: 'Template name' })
  @Column({ type: 'varchar', length: 255 })
  name: string;

  @ApiProperty({ description: 'Template description', required: false })
  @Column({ type: 'text', nullable: true })
  description?: string;

  @ApiProperty({
    description: 'Template category',
    enum: TaskCategory,
  })
  @Column({ type: 'enum', enum: TaskCategory })
  category: TaskCategory;

  @ApiProperty({ description: 'Template subcategory', required: false })
  @Column({ type: 'varchar', length: 100, nullable: true })
  subcategory?: string;

  @ApiProperty({ description: 'Whether template is active', default: true })
  @Column({ type: 'boolean', default: true })
  is_active: boolean;

  @ApiProperty({
    description: 'Number of times template has been used',
    default: 0,
  })
  @Column({ type: 'int', default: 0 })
  usage_count: number;

  @ApiProperty({
    description: 'User ID who created the template',
    required: false,
  })
  @Column({ type: 'int', nullable: true })
  created_by?: number;

  @ApiProperty({
    description: 'User ID who last updated the template',
    required: false,
  })
  @Column({ type: 'int', nullable: true })
  updated_by?: number;

  @ApiProperty({ description: 'Creation timestamp' })
  @CreateDateColumn()
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  @UpdateDateColumn()
  updated_at: Date;

  @ApiProperty({
    description: 'Template sections with requirement items',
    type: () => [RequirementSection],
  })
  @OneToMany(
    () => RequirementSection,
    (section) => section.requirements_template,
    {
      cascade: true,
      eager: true,
    },
  )
  sections: RequirementSection[];
}
