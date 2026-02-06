import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose, { HydratedDocument } from 'mongoose';
import { ApiKey, availableApiKeys } from 'src/apikey/schemas/apikey.schema';
import { User } from 'src/users/schemas/user.schema';

export type MultiUnitPricingDocument = HydratedDocument<MultiUnitPricing>;

@Schema({ timestamps: true })
export class MultiUnitPricing {
  @Prop({ required: true })
  id: string;

  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true })
  owner: User;

  // Assuming this field references the API key used to fetch/create the listing.
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'ApiKey', required: true })
  apiKey: ApiKey;

  @Prop({ required: true })
  multiunit_id: string;

  @Prop({ required: true })
  neighborhood_class: string;

  @Prop({ required: true })
  beyond_pricing_id: string;

  @Prop({ required: true })
  ru_pricing_id: string;

  @Prop({ required: true })
  city_class: string;

  @Prop()
  price_labs_id: string | null;

  @Prop({ required: true })
  property_type_class: string;

  @Prop({ required: true })
  global_class: string;

  // Channel from which this listing originates (e.g., 'hostaway', 'airbnb', 'bookingcom').
  @Prop({
    required: true,
    enum: availableApiKeys,
  })
  channel: string;

  // Channel from which this listing originates (e.g., 'hostaway', 'airbnb', 'bookingcom').
  @Prop({
    required: true,
    enum: availableApiKeys,
  })
  pms: string;
}

export const MultiUnitPricingSchema =
  SchemaFactory.createForClass(MultiUnitPricing);
