import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type KeyMappingDocument = KeyMapping & Document;

@Schema({ timestamps: true })
export class KeyMapping {
  @Prop({ required: true, unique: true })
  internal_name: string;

  @Prop({ required: true, unique: true })
  keycafe_key: string;

  @Prop({ required: true, unique: true })
  keycafe_key_id: string;
}

export const KeyMappingSchema = SchemaFactory.createForClass(KeyMapping);
