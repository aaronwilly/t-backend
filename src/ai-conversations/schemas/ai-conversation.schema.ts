import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose, { HydratedDocument } from 'mongoose';

export type AIConversationDocument = HydratedDocument<AIConversation>;

@Schema({ timestamps: true })
export class AIConversation {
  @Prop({ required: true, type: mongoose.Schema.Types.ObjectId, ref: 'User' })
  user_id: mongoose.Types.ObjectId;

  @Prop({ required: true })
  title: string;

  @Prop({ type: [Object], default: [] })
  messages: {
    id: string;
    role: 'user' | 'assistant' | 'system' | 'tool';
    content?: string;
    parts?: any[];
    createdAt: Date;
  }[];

  @Prop({ default: false })
  is_archived: boolean;

  @Prop()
  last_message_at: Date;
}

export const AIConversationSchema =
  SchemaFactory.createForClass(AIConversation);

// Add indexes for faster queries
AIConversationSchema.index({ user_id: 1, last_message_at: -1 });
AIConversationSchema.index({ user_id: 1, is_archived: 1 });
