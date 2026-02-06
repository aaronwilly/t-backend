import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { ApiProperty } from '@nestjs/swagger';

@Schema({
  collection: 'factCategories',
  timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
})
export class FactCategory extends Document {
  @ApiProperty({ description: 'Category name' })
  @Prop({ required: true, unique: true, maxlength: 255 })
  name: string;

  @ApiProperty({ description: 'Category description' })
  @Prop()
  description?: string;

  @ApiProperty({ description: 'Whether the category is active' })
  @Prop({ default: true })
  is_active: boolean;

  @ApiProperty({ description: 'Order for sorting categories' })
  @Prop({ default: 0 })
  order: number;

  @ApiProperty({ description: 'Creation timestamp' })
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  updated_at: Date;
}

export const FactCategorySchema = SchemaFactory.createForClass(FactCategory);
