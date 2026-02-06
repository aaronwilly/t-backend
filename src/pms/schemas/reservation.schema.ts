import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose, { HydratedDocument } from 'mongoose';
import { ApiKey, availableApiKeys } from 'src/apikey/schemas/apikey.schema';
import { User } from 'src/users/schemas/user.schema';

export type ReservationDocument = HydratedDocument<Reservation>;

const reservationTypes = [
  ReservationTypeNames.reservation,
  ReservationTypeNames.block,
];
export const enum ReservationTypeNames {
  reservation = 'reservation',
  block = 'block',
}

@Schema({ timestamps: true })
export class Reservation {
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true })
  owner: User;

  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'ApiKey', required: true })
  apiKey: ApiKey;

  @Prop({
    required: false,
  })
  channel: string;

  @Prop({
    required: true,
    enum: availableApiKeys,
  })
  pms: string;

  @Prop({
    required: true,
    enum: reservationTypes,
    default: ReservationTypeNames.reservation,
  })
  attributeType: string;

  @Prop({
    default: false,
  })
  priceSyncOn: boolean;

  @Prop({ required: true })
  reservationId: string;

  @Prop({ required: false })
  subtype: string;

  @Prop({ required: true })
  id: string;

  @Prop()
  propertyId: string;

  /*
  Why is this created?
  For duplicate listings we are assigning propertyId to main one so this backup propertyId is created
  */
  // @Prop()
  // duplicatePropertyId: string;

  @Prop()
  lastModified: Date;

  @Prop()
  checkInDate: Date;

  @Prop()
  checkOutDate: Date;

  @Prop()
  numberOfGuests: number;

  @Prop()
  priceClient: number;

  @Prop()
  chargeablePrice: number;

  @Prop()
  afterFees: number;

  @Prop()
  guestFirstName: string;

  @Prop()
  guestLastName: string;

  @Prop()
  guestEmail: string;

  @Prop()
  guestPhone: string;

  @Prop()
  guestAddress: string;

  @Prop()
  guestZipCode: string;

  @Prop()
  guestCountry: string;

  @Prop()
  comments: string;

  @Prop()
  pmsReservationStatus: string;

  @Prop()
  cleaningFeePublic: number;

  @Prop()
  cleaningFeeInternal: number;

  @Prop()
  lengthOfStay: number;

  @Prop()
  nightlyRate: number;

  @Prop()
  afterFeesNightly: number;

  @Prop()
  reservationStatus: string;

  @Prop()
  channelReservationId: string;

  @Prop()
  ownerPayout: number;

  @Prop()
  localTax: number;

  @Prop()
  channelFee: number;

  @Prop()
  cancellationFee: number;

  // reservationCreatedAt
  @Prop()
  reservationCreatedAt: Date;

  @Prop({
    default: false,
  })
  isOverbooked: boolean;

  @Prop({
    default: false,
  })
  isFriendsFamily: boolean;

  @Prop()
  dateToForMelted: Date;

  @Prop()
  bankPrice: number; // Price before fees

  @Prop()
  bankPriceNightly: number;
}

export const ReservationSchema = SchemaFactory.createForClass(Reservation);
