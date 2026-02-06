import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose, { HydratedDocument } from 'mongoose';
import { ZendeskUser } from 'src/zendesk-user/schemas/zendesk-users.schema';

export type ZendeskCommentDocument = HydratedDocument<ZendeskComment>;

@Schema()
export class ZendeskComment {
  @Prop({ required: true, unique: true })
  id: string; // Changed to string to support conversation log IDs

  @Prop({ required: true })
  ticket_id: number;

  @Prop({ required: true })
  type: string; // e.g. "Comment", "Messaging::ConversationMessage"

  @Prop({
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ZendeskUser',
    required: false,
  })
  author_id: ZendeskUser | null;

  // Traditional comment fields
  @Prop()
  body?: string;

  @Prop()
  html_body?: string;

  @Prop()
  plain_body?: string;

  @Prop({ default: true })
  public?: boolean;

  @Prop({ type: [Object], default: [] })
  attachments: any[];

  @Prop()
  audit_id?: number;

  @Prop({
    type: {
      channel: { type: String },
      source: {
        from: { type: Object, default: {} },
        to: { type: Object, default: {} },
        rel: { type: String, default: null },
      },
    },
  })
  via?: {
    channel: string;
    source: {
      from: Record<string, any>;
      to: Record<string, any>;
      rel: string | null;
    };
  };

  @Prop({ required: true })
  created_at: Date;

  @Prop({
    type: {
      system: {
        client: { type: String },
        ip_address: { type: String },
        location: { type: String },
        latitude: { type: Number },
        longitude: { type: Number },
      },
      custom: { type: Object, default: {} },
      notifications_suppressed_for: { type: [Number], default: [] },
      public: { type: Boolean },
      ticket_version: { type: Number },
    },
  })
  metadata?: {
    system?: {
      client?: string;
      ip_address?: string;
      location?: string;
      latitude?: number;
      longitude?: number;
    };
    custom?: Record<string, any>;
    notifications_suppressed_for?: number[];
    public?: boolean;
    ticket_version?: number;
  };

  // Conversation message specific fields
  @Prop({
    type: {
      text: { type: String },
      type: { type: String },
      body: { type: String },
      html_text: { type: String },
      actions: { type: [Object], default: [] },
    },
  })
  content?: {
    text?: string;
    type?: string;
    body?: string;
    html_text?: string;
    actions?: any[];
  };

  @Prop()
  received_at?: Date;

  @Prop()
  reference?: string; // e.g. "zen:ticket_event:8639371328313", "zen:sunco:conversation_message:6807603a38564290f5a086c2"

  @Prop({
    type: {
      type: { type: String },
      avatar_url: { type: String },
      display_name: { type: String },
      'zen:sunco:user_id': { type: String },
      'zen:support:user_id': { type: Number },
    },
  })
  author?: {
    type?: string; // "agent", "user", "bot"
    avatar_url?: string;
    display_name?: string;
    'zen:sunco:user_id'?: string;
    'zen:support:user_id'?: number;
  };

  @Prop({
    type: {
      type: { type: String },
    },
  })
  source?: {
    type?: string; // e.g. "zd:answerBot"
  };
}

export const ZendeskCommentSchema =
  SchemaFactory.createForClass(ZendeskComment);
