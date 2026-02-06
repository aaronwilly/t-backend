import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type UserDocument = HydratedDocument<User>;

@Schema({ timestamps: true }) // Enables timestamps
export class User {
  @Prop()
  username: string;

  @Prop()
  email: string;

  @Prop()
  password: string;

  @Prop({
    required: true,
    default: 'customer',
  })
  role: string;

  @Prop()
  logo?: string;

  @Prop({ type: [String], default: [] })
  buildings?: string[]; // Array of building names the user has access to

  @Prop({ type: [String], default: [] })
  cities?: string[]; // Array of city names the user has access to (for city-level permissions)

  @Prop()
  slack_profile_id?: string;

  @Prop()
  slack_email?: string; // Alternative email for Slack lookup when different from primary email

  @Prop({ unique: true, sparse: true })
  breezeway_user_id?: number; // Breezeway user ID for task assignment mapping

  @Prop()
  preferred_language?: string; // Preferred language code (e.g. "en", "es") for the user
}

export const UserSchema = SchemaFactory.createForClass(User);
