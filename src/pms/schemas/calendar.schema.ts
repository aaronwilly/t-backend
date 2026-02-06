import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose, { HydratedDocument } from 'mongoose';
import { ApiKey } from 'src/apikey/schemas/apikey.schema';
import { User } from 'src/users/schemas/user.schema';
import { Reservation } from './reservation.schema';

export type CalendarDocument = HydratedDocument<Calendar>;

@Schema({ timestamps: false, collection: 'calendar' })
export class Calendar {
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true })
  owner: User;

  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'ApiKey', required: true })
  apiKey: ApiKey;

  @Prop({
    type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Reservation' }],
    default: [],
    required: false,
  })
  reservations: Reservation[];

  @Prop({
    type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Reservation' }],
    default: [],
    required: false,
  })
  manualBlockReservations: Reservation[];

  @Prop({
    required: false,
  })
  minStay: number;

  @Prop({
    required: false,
  })
  minStayBusinessHour: number;

  @Prop({
    required: false,
  })
  totalCapacity: number;

  @Prop({
    required: false,
  })
  totalAvailable: number;

  @Prop({ type: String, required: true })
  externalListingId: string; // ExternalListingId of multi unit id / single unit id

  @Prop({
    required: true,
  })
  date: Date;

  @Prop({ required: true, default: false })
  isBlocked: boolean;
}

export const CalendarSchema = SchemaFactory.createForClass(Calendar);

CalendarSchema.index({ date: 1, externalListingId: 1 }, { unique: true });

// Add indexes for better query performance
// CalendarSchema.index({ owner: 1, date: 1 });
// CalendarSchema.index({ apiKey: 1, date: 1 });
// CalendarSchema.index({ reservation: 1 });
// CalendarSchema.index({ manualBlockReservation: 1 });
// CalendarSchema.index({ date: 1, isBlocked: 1 });
