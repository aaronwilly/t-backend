import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose, { HydratedDocument } from 'mongoose';
import { ApiKey } from 'src/apikey/schemas/apikey.schema';
import { User } from 'src/users/schemas/user.schema';

export type CityDocument = HydratedDocument<City>;

@Schema({
  timestamps: true,
})
export class City {
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true })
  owner: User;

  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'ApiKey', required: true })
  apiKey: ApiKey;

  @Prop({
    required: true,
  })
  city: string;

  @Prop({
    required: true,
  })
  country: string;

  @Prop({
    required: true,
    default: null,
  })
  pricelabsId: string;

  @Prop({
    default: null,
  })
  beyondPricingId: string;
}

// Create the schema first
const CitySchema = SchemaFactory.createForClass(City);

export { CitySchema };
