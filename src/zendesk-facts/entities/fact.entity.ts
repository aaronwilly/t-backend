import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToMany,
  JoinTable,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';
import { FactCategory } from './category.entity';

export enum FactLevel {
  GLOBAL = 'global',
  CITY = 'city',
  MULTI_UNIT = 'multi_unit',
  LISTING = 'listing',
}

export enum FactPriority {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical',
}

@Entity('facts')
export class Fact {
  @ApiProperty({ description: 'Unique identifier for the fact' })
  @PrimaryGeneratedColumn()
  id: number;

  @ApiProperty({ description: 'Fact title' })
  @Column({ type: 'varchar', length: 200 })
  title: string;

  @ApiProperty({ description: 'Fact content' })
  @Column({ type: 'text' })
  content: string;

  @ApiProperty({
    description: 'Hierarchical level of the fact',
    enum: FactLevel,
  })
  @Column({ type: 'enum', enum: FactLevel })
  level: FactLevel;

  @ApiProperty({
    description: 'Priority level of the fact',
    enum: FactPriority,
  })
  @Column({ type: 'enum', enum: FactPriority, default: FactPriority.MEDIUM })
  priority: FactPriority;

  @ApiProperty({ description: 'City ID (required when level is CITY)' })
  @Column({ type: 'varchar', length: 255, nullable: true })
  city_id?: string;

  @ApiProperty({
    description: 'Multi-unit ID (required when level is MULTI_UNIT)',
  })
  @Column({ type: 'varchar', length: 255, nullable: true })
  multi_unit_id?: string;

  @ApiProperty({ description: 'Listing ID (required when level is LISTING)' })
  @Column({ type: 'varchar', length: 255, nullable: true })
  listing_id?: string;

  @ApiProperty({ description: 'Whether the fact is active' })
  @Column({ type: 'boolean', default: true })
  is_active: boolean;

  @ApiProperty({ description: 'When the fact becomes effective' })
  @Column({ type: 'datetime', nullable: true })
  effective_from?: Date;

  @ApiProperty({ description: 'When the fact expires' })
  @Column({ type: 'datetime', nullable: true })
  effective_until?: Date;

  @ApiProperty({ description: 'Tags for better searchability' })
  @Column({ type: 'json', nullable: true })
  tags?: string[];

  @ApiProperty({ description: 'Additional metadata' })
  @Column({ type: 'json', nullable: true })
  metadata?: Record<string, any>;

  @ApiProperty({ description: 'Source of the fact' })
  @Column({ type: 'varchar', length: 255, nullable: true })
  source?: string;

  @ApiProperty({ description: 'Source URL for verification' })
  @Column({ type: 'varchar', length: 500, nullable: true })
  source_url?: string;

  @ApiProperty({ description: 'Last verification date' })
  @Column({ type: 'datetime', nullable: true })
  last_verified?: Date;

  @ApiProperty({
    description: 'Whether this fact overrides parent-level facts',
  })
  @Column({ type: 'boolean', default: false })
  overrides_parent: boolean;

  @ApiProperty({ description: 'Parent fact ID if this is an override' })
  @Column({ type: 'int', nullable: true })
  parent_fact_id?: number;

  @ApiProperty({ description: 'Parent fact relation' })
  @ManyToOne(() => Fact, { nullable: true })
  @JoinColumn({ name: 'parent_fact_id' })
  parent_fact?: Fact;

  @ApiProperty({ description: 'Language code' })
  @Column({ type: 'varchar', length: 10, default: 'en' })
  language: string;

  @ApiProperty({ description: 'Translations in other languages' })
  @Column({ type: 'json', nullable: true })
  translations?: Record<string, string>;

  @ApiProperty({ description: 'Usage tracking count' })
  @Column({ type: 'int', default: 0 })
  usage_count: number;

  @ApiProperty({ description: 'Last usage timestamp' })
  @Column({ type: 'datetime', nullable: true })
  last_used?: Date;

  @ApiProperty({ description: 'AI categorization confidence score (0-1)' })
  @Column({ type: 'decimal', precision: 3, scale: 2, nullable: true })
  categorization_confidence?: number;

  @ApiProperty({ description: 'Categories associated with this fact' })
  @ManyToMany(() => FactCategory, (category) => category.facts)
  @JoinTable({
    name: 'fact_category_mappings',
    joinColumn: { name: 'fact_id', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'category_id', referencedColumnName: 'id' },
  })
  categories: FactCategory[];

  @ApiProperty({ description: 'Creation timestamp' })
  @CreateDateColumn()
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  @UpdateDateColumn()
  updated_at: Date;
}
