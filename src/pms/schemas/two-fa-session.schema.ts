import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type TwoFASessionDocument = HydratedDocument<TwoFASession>;

@Schema({
  timestamps: true, // Automatically adds createdAt and updatedAt fields
})
export class TwoFASession {
  @Prop({
    required: true,
  })
  email: string;

  @Prop({
    default: null,
  })
  code: string;

  @Prop({
    default: null,
  })
  jwtToken: string;
}

// Create the schema
const TwoFASessionSchema = SchemaFactory.createForClass(TwoFASession);
export { TwoFASessionSchema };
