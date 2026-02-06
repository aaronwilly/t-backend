import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import * as mongoose from 'mongoose';
import { User } from 'src/users/schemas/user.schema';

export type ApiKeyDocument = HydratedDocument<ApiKey>;

const availableApiKeys = [
  ApiKeyNames.Hostaway,
  ApiKeyNames.RentalsUnited,
  ApiKeyNames.Guesty,
];
@Schema({ timestamps: true }) // Enables timestamps
export class ApiKey {
  @Prop({
    required: true,
    enum: availableApiKeys,
  })
  name: string;

  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true })
  owner: User;

  @Prop({
    required: true,
    default: true,
  })
  active: boolean;

  @Prop()
  updatedAt?: Date;

  @Prop()
  guestyTokenUpdatedAt?: Date;

  // -------- Hostaway specific fields --------
  @Prop({
    required: false,
  })
  hostawayAccessToken: string;

  @Prop({
    required: false,
  })
  hostawayAccountId: string;

  @Prop({
    type: String,
    required: false,
  })
  guestyAccountId: string;

  @Prop({
    required: false,
  })
  hostawayApiKey: string;
  // -------- End Hostaway specific fields --------

  // -------- Rentals United specific fields --------

  @Prop({
    required: false,
  })
  rentalsUnitedUsername: string;

  @Prop({
    required: false,
  })
  rentalsUnitedPassword: string;
  // -------- End Rentals United specific fields --------

  // -------- Guesty specific fields --------
  @Prop({
    type: String,
    required: false,
  })
  guestyApiToken?: string;
  // -------- End Guesty specific fields --------
}

export const ApiKeySchema = SchemaFactory.createForClass(ApiKey);

const enum ApiKeyNames {
  Hostaway = 'hostaway',
  RentalsUnited = 'rentals_united',
  Guesty = 'guesty',
  Lodgify = 'lodgify',
  IGMS = 'igms',
  OwnerRez = 'ownerrez',
}

export { ApiKeyNames, availableApiKeys };
