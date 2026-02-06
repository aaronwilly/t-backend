import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose, { HydratedDocument } from 'mongoose';
import { ApiKey, availableApiKeys } from 'src/apikey/schemas/apikey.schema';
import { User } from 'src/users/schemas/user.schema';

export type DirectPmsAccessDocument = HydratedDocument<DirectPmsAccess>;

@Schema({
  timestamps: true,
})
export class DirectPmsAccess {
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true })
  owner: User;

  @Prop({
    required: true,
    enum: availableApiKeys,
  })
  pms: string;

  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'ApiKey', required: true })
  apiKey: ApiKey;

  @Prop({
    required: true,
  })
  email: string;

  @Prop({
    required: true,
  })
  password: string;
}

const DirectPmsAccessSchema = SchemaFactory.createForClass(DirectPmsAccess);

export { DirectPmsAccessSchema };
