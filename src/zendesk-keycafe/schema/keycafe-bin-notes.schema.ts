import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type BinNoteDocument = BinNote & Document;

@Schema({ timestamps: true, collection: 'bin_notes' })
export class BinNote {
  @Prop({ required: true, unique: true })
  binId: string;

  @Prop()
  note: string;
}

export const BinNoteSchema = SchemaFactory.createForClass(BinNote);
