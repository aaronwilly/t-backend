import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type PricingParamsDocument = HydratedDocument<PricingParams>;

@Schema({ timestamps: true })
export class PricingParams {
  @Prop({ default: null })
  id: number | null;

  @Prop({ required: true })
  param: string;

  @Prop({ required: true })
  pricing_param_class: string;

  @Prop({ required: true })
  val: string;

  @Prop({ default: null })
  notes: string | null;
}

export const PricingParamsSchema = SchemaFactory.createForClass(PricingParams);
