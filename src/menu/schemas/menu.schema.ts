import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type MenuDocument = HydratedDocument<Menu>;

@Schema({ timestamps: true })
export class Menu {
  @Prop({ required: true })
  title: string;

  @Prop({ required: true })
  url: string;

  @Prop({ required: true })
  category: string;

  @Prop({ required: true })
  description: string;

  @Prop({ default: 0 })
  order: number;

  @Prop({ default: true })
  active: boolean;

  @Prop()
  icon?: string;

  @Prop()
  parentId?: string;

  @Prop({ default: false })
  isSubmenu: boolean;
}

export const MenuSchema = SchemaFactory.createForClass(Menu);
