import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type KeycafeEventDocument = KeycafeEvent & Document;

@Schema({ timestamps: true, collection: 'keycafe_events' })
export class KeycafeEvent {
  @Prop({ required: true }) bin: string;
  @Prop({ required: true }) type: string;
  @Prop({ required: true }) dateCreated: string;
  @Prop({ required: true }) boxSerialNumber: string;

  @Prop({ required: true }) keyId: number;
  @Prop() keyName?: string;
  @Prop() keyDescription?: string;
  @Prop() keySerialNumber?: string;

  @Prop({ required: true }) userId: number;
  @Prop() userName?: string;
  @Prop() userEmail?: string;
  @Prop() userOrganization?: string;

  @Prop({ type: Object })
  rawPayload?: Record<string, any>;
}

export const KeycafeEventSchema = SchemaFactory.createForClass(KeycafeEvent);
