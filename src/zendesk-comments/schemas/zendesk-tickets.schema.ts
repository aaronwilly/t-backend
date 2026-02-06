import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose, { HydratedDocument } from 'mongoose';
import { ZendeskUser } from 'src/zendesk-user/schemas/zendesk-users.schema';

export type ZendeskTicketDocument = HydratedDocument<ZendeskTicket>;

@Schema({
  timestamps: {
    createdAt: 'created_at',
    updatedAt: 'updated_at',
  },
})
export class ZendeskTicket {
  @Prop({ required: true, unique: true })
  id: number;

  @Prop({
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ZendeskUser',
    required: false,
  })
  requester_id?: ZendeskUser;

  @Prop({
    required: false,
  })
  requester_phone?: string;

  @Prop({
    required: false,
  })
  requester_email?: string;

  @Prop({
    required: false,
  })
  requester_name?: string;

  @Prop({
    required: false,
  })
  requester_secondary_email?: string;

  @Prop({
    required: false,
  })
  hyatus_user_id?: number;

  @Prop({
    required: false,
  })
  reservation_id?: number;

  @Prop({
    required: false,
  })
  old_classification_reservation_id?: number;

  @Prop({
    required: false,
  })
  last_comment_at?: Date;

  @Prop({
    required: false,
  })
  summary_generated_datetime?: Date;

  @Prop({
    required: false,
  })
  summary?: string;

  @Prop({
    required: false,
  })
  status: number;

  @Prop({
    required: false,
  })
  next_response?: string;

  @Prop({
    required: false,
  })
  next_response_generated_at?: Date;

  @Prop({
    required: false,
  })
  last_enduser_comment_id?: number;

  @Prop({
    required: false,
    type: Object,
  })
  conversation_identification_response?: any;

  @Prop({
    required: false,
  })
  conversation_identification_updated_at?: Date;

  @Prop({
    required: false,
    default: false,
  })
  manual_reservation_override?: boolean;

  @Prop({
    required: false,
    default: false,
  })
  issue_solved?: boolean;

  @Prop({
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ZendeskUser',
    required: false,
  })
  assignee_id?: ZendeskUser;

  @Prop()
  created_at: Date;

  @Prop()
  updated_at: Date;
}
export const ZendeskTicketSchema = SchemaFactory.createForClass(ZendeskTicket);

// Map status to numerical values for internal processing
export const status_map = {
  new: 5,
  open: 4,
  'in-progress': 3,
  pending: 3,
  hold: 2,
  solved: 1,
  closed: 0,
};
