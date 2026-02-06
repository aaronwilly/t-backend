import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose, { HydratedDocument } from 'mongoose';
import { ApiKey, availableApiKeys } from 'src/apikey/schemas/apikey.schema';
import { User } from 'src/users/schemas/user.schema';
import { Reservation } from './reservation.schema';

export type ReservationMeltedDocument = HydratedDocument<ReservationMelted>;

@Schema({ timestamps: false, collection: 'reservations-melted' })
export class ReservationMelted {
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true })
  owner: User;

  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'ApiKey', required: true })
  apiKey: ApiKey;

  @Prop({
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Reservation',
    required: false,
  })
  reservation: Reservation;

  @Prop({
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Reservation',
    required: false,
  })
  manualBlockReservation: Reservation;

  @Prop({
    required: true,
    enum: availableApiKeys,
  })
  pms: string;

  @Prop({ required: false })
  reservationId: string;

  @Prop({
    required: false,
  })
  propertyId: string;

  @Prop({
    required: false,
  })
  linkedVacantPropertyId: string;

  @Prop({
    required: true,
  })
  date: Date;

  // Conbine dateCreated and propertyId
  // @Prop({ required: true, unique: true })
  // uniqueId: string;

  // Reservation status
  @Prop({ required: true, default: 'vacant' })
  status: string;
}

export const ReservationMeltedSchema =
  SchemaFactory.createForClass(ReservationMelted);
