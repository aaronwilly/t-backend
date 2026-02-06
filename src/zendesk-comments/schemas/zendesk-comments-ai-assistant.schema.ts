import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose, { HydratedDocument } from 'mongoose';
import { ZendeskUser } from 'src/zendesk-user/schemas/zendesk-users.schema';

export type ZendeskCommentsAIAssistantDocument =
  HydratedDocument<ZendeskCommentsAIAssistant>;

@Schema({
  timestamps: {
    createdAt: 'created_at',
    updatedAt: 'updated_at',
  },
})
export class ZendeskCommentsAIAssistant {
  @Prop({ required: true })
  slug: string;

  @Prop({
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ZendeskUser',
    required: false,
    default: null,
  })
  user: ZendeskUser | null;

  @Prop({
    required: true,
    type: mongoose.Schema.Types.Mixed,
  })
  conversations: any;

  @Prop({ required: true, unique: true })
  thread_id: string;
}

export const ZendeskCommentsAIAssistantSchema = SchemaFactory.createForClass(
  ZendeskCommentsAIAssistant,
);
