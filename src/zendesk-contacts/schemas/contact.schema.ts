import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type ContactDocument = HydratedDocument<Contact>;

// Individual contact info schema
@Schema({ _id: false })
export class ContactInfo {
  @Prop({ required: true })
  name: string;

  @Prop({ required: true })
  email: string;

  @Prop()
  phone?: string;

  @Prop({
    required: true,
    enum: [
      'primary_guest',
      'additional_guest',
      'zendesk_ticket',
      'external_crm',
      'support_ticket',
    ],
    default: 'primary_guest',
  })
  contact_type: string;

  @Prop({ type: Object })
  source_data?: any; // Store additional data from the source

  @Prop()
  source_id?: string; // Reference to source ID (reservation_id, ticket_id, etc.)

  @Prop()
  additional_guest_id?: string; // Reference to additional guest ID if applicable

  @Prop({ default: Date.now })
  added_at: Date;
}

export const ContactInfoSchema = SchemaFactory.createForClass(ContactInfo);

// Main contact document schema
@Schema({ timestamps: true })
export class Contact {
  @Prop()
  user_id?: string; // User ID if available

  @Prop()
  primary_email?: string; // Primary email to group contacts

  @Prop()
  primary_phone?: string; // Primary phone to group contacts

  @Prop({ type: [ContactInfoSchema], default: [] })
  contacts: ContactInfo[]; // Array of all contacts for this user/group

  @Prop({ type: [String], default: [] })
  reservation_ids: string[]; // Track all reservation IDs associated with this contact group

  @Prop({ type: [String], default: [] })
  zendesk_user_ids: string[]; // Track all Zendesk user IDs associated with this contact group

  @Prop({ type: Object })
  metadata?: any; // Additional metadata for the contact group

  @Prop({ type: String })
  type: string;
}

export const ContactSchema = SchemaFactory.createForClass(Contact);

// Drop old indexes that might conflict
ContactSchema.index(
  { email: 1, reservation_id: 1 },
  { unique: false, sparse: true },
);
ContactSchema.index(
  { phone: 1, reservation_id: 1 },
  { unique: false, sparse: true },
);

// Create indexes for efficient querying
ContactSchema.index({ user_id: 1 }, { sparse: true });
ContactSchema.index({ primary_email: 1 }, { sparse: true });
ContactSchema.index({ primary_phone: 1 }, { sparse: true });
ContactSchema.index({ reservation_ids: 1 });
ContactSchema.index({ 'contacts.email': 1 });
ContactSchema.index({ 'contacts.phone': 1 }, { sparse: true });
