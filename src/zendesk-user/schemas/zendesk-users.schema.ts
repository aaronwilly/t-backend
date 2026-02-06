import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type ZendeskUserDocument = HydratedDocument<ZendeskUser>;

@Schema()
export class ZendeskUser {
  @Prop({ required: true, unique: true })
  id: number;

  @Prop({ required: true })
  url: string;

  @Prop({ required: true })
  name: string;

  @Prop({ required: true })
  email: string;

  @Prop({ required: true })
  created_at: Date;

  @Prop({ required: true })
  updated_at: Date;

  @Prop()
  time_zone?: string;

  @Prop()
  iana_time_zone?: string;

  @Prop()
  phone?: string;

  @Prop()
  shared_phone_number?: string;

  @Prop({
    required: false,
  })
  summary_generated_datetime?: Date;

  @Prop({
    required: false,
  })
  summary?: string;

  @Prop({
    type: {
      url: String,
      id: Number,
      file_name: String,
      content_url: String,
      mapped_content_url: String,
      content_type: String,
      size: Number,
      width: Number,
      height: Number,
      inline: Boolean,
      deleted: Boolean,
      thumbnails: [
        {
          url: String,
          id: Number,
          file_name: String,
          content_url: String,
          mapped_content_url: String,
          content_type: String,
          size: Number,
          width: Number,
          height: Number,
          inline: Boolean,
          deleted: Boolean,
        },
      ],
    },
  })
  photo?: {
    url: string;
    id: number;
    file_name: string;
    content_url: string;
    mapped_content_url: string;
    content_type: string;
    size: number;
    width: number;
    height: number;
    inline: boolean;
    deleted: boolean;
    thumbnails?: {
      url: string;
      id: number;
      file_name: string;
      content_url: string;
      mapped_content_url: string;
      content_type: string;
      size: number;
      width: number;
      height: number;
      inline: boolean;
      deleted: boolean;
    }[];
  };

  @Prop()
  locale_id?: number;

  @Prop()
  locale?: string;

  @Prop()
  organization_id?: number;

  @Prop()
  role?: string;

  @Prop({ required: true })
  verified: boolean;

  @Prop()
  external_id?: string;

  @Prop([String])
  tags?: string[];

  @Prop()
  alias?: string;

  @Prop({ required: true })
  active: boolean;

  @Prop({ required: true })
  shared: boolean;

  @Prop({ required: true })
  shared_agent: boolean;

  @Prop()
  last_login_at?: Date;

  @Prop()
  two_factor_auth_enabled?: boolean;

  @Prop()
  signature?: string;

  @Prop()
  details?: string;

  @Prop()
  notes?: string;

  @Prop()
  role_type?: number;

  @Prop()
  custom_role_id?: number;

  @Prop({ required: true })
  moderator: boolean;

  @Prop()
  ticket_restriction?: string; // e.g. "requested"

  @Prop({ required: true })
  only_private_comments: boolean;

  @Prop({ required: true })
  restricted_agent: boolean;

  @Prop({ required: true })
  suspended: boolean;

  @Prop()
  default_group_id?: number;

  @Prop({ required: true })
  report_csv: boolean;

  @Prop({ type: Object, default: {} })
  user_fields?: Record<string, any>;
}

export const ZendeskUserSchema = SchemaFactory.createForClass(ZendeskUser);
