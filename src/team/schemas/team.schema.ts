import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import * as mongoose from 'mongoose';
import { User } from 'src/users/schemas/user.schema';

export type TeamDocument = HydratedDocument<Team>;

@Schema({ timestamps: true }) // Enables timestamps
export class Team {
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true })
  owner: User;

  @Prop({ required: true })
  name: string;

  @Prop({ type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }] })
  members: User[];

  @Prop({
    required: true,
    default: true,
  })
  active: boolean;

  @Prop()
  description?: string;
}

export const TeamSchema = SchemaFactory.createForClass(Team);
