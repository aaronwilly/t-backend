import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose, { HydratedDocument } from 'mongoose';
import { ApiKey, availableApiKeys } from 'src/apikey/schemas/apikey.schema';
import { User } from 'src/users/schemas/user.schema';

export type ListingDocument = HydratedDocument<Listing>;

@Schema({
  timestamps: {
    createdAt: 'importedDate',
    updatedAt: 'updatedAt',
  },
  toJSON: { virtuals: true }, // Ensure virtuals are included in JSON output
  toObject: { virtuals: true }, // Ensure virtuals are included in object output
})
export class Listing {
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true })
  owner: User;

  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'ApiKey', required: true })
  apiKey: ApiKey;

  @Prop()
  channel: string;

  @Prop({
    required: true,
    enum: availableApiKeys,
  })
  pms: string;

  // externalListingId is the id of the listing from the channel
  @Prop({ required: true })
  externalListingId: string;

  // parentExternalId is the id of the main listing if parentExternalId is not equal to externalListingId then it is a duplicate listing
  @Prop({ required: true })
  parentExternalId: string;

  @Prop()
  name?: string;

  @Prop()
  description?: string;

  @Prop()
  neighborhoodClass?: string;

  @Prop()
  propertyType?: string;

  @Prop({
    type: Date,
    default: Date.now(),
  })
  priceSyncedAt?: Date;

  @Prop({
    type: Date,
  })
  propertyLaunchDate?: Date;

  @Prop({
    type: Date,
  })
  createdAt?: Date;

  @Prop({
    type: Date,
  })
  aptEndDate?: Date;

  @Prop({
    type: Boolean,
    default: false,
  })
  enablePriceSync?: boolean;

  @Prop({
    type: {
      street: { type: String },
      city: { type: String },
      state: { type: String },
      zipcode: { type: String },
      country: { type: String },
      countryCode: { type: String },
    },
  })
  address?: {
    street?: string;
    city?: string;
    state?: string;
    zipcode?: string;
    country?: string;
    countryCode?: string;
  };

  @Prop()
  latitude?: number;

  @Prop()
  longitude?: number;

  @Prop()
  pricePerNight?: number;

  @Prop()
  monthlyPriceFactor?: number;

  @Prop()
  weeklyPriceFactor?: number;

  @Prop()
  currency?: string;

  @Prop()
  maxGuests?: number;

  @Prop()
  bedrooms?: number;

  @Prop()
  beds?: number;

  @Prop()
  bathrooms?: number;

  @Prop([String])
  images?: string[];

  @Prop([String])
  amenities?: string[];

  @Prop()
  cancellationPolicy?: string;

  @Prop()
  houseRules?: string;

  @Prop()
  typeOfUnit?: string;

  // parentListingId is the id of MLT unit/ multi unit listing
  @Prop()
  parentListingId?: string;

  @Prop({
    default: false,
  })
  isDynamicMinStayEnable?: number;

  @Prop({
    type: {
      minStay: { type: Number, default: null }, // Configurable min nights during business hours
      startHour: { type: Number, default: 8 }, // 8 AM ET
      startMinute: { type: Number, default: 30 }, // 30 mins (8:30 AM)
      endHour: { type: Number, default: 17 }, // 5 PM ET
      endMinute: { type: Number, default: 30 }, // 30 mins (5:30 PM)
      daysOfWeek: { type: [Number], default: [1, 2, 3, 4, 5] }, // Mon-Fri (0=Sun, 6=Sat)
      timezone: { type: String, default: 'America/New_York' }, // ET
    },
    default: () => ({
      startHour: 8,
      startMinute: 30,
      endHour: 17,
      endMinute: 30,
      daysOfWeek: [1, 2, 3, 4, 5], // Monday to Friday
      timezone: 'America/New_York',
    }),
  })
  businessHoursMinStay?: {
    minStay?: number | null; // Only this field is editable
    startHour?: number;
    startMinute?: number;
    endHour?: number;
    endMinute?: number;
    daysOfWeek?: number[];
    timezone?: string;
  };

  @Prop()
  checkInTime?: number;

  @Prop()
  checkOutTime?: number;

  @Prop()
  minimumNights?: number;

  @Prop()
  maximumNights?: number;

  @Prop({
    default: 0,
  })
  numberOfUnits?: number;

  @Prop()
  instantBookable?: boolean;

  @Prop()
  starRating?: number;

  @Prop()
  externalListingUrls?: {
    source: string;
    url: string;
  }[];

  @Prop({
    type: Boolean,
    default: false,
  })
  isScrapeEnable?: boolean;

  @Prop({
    type: Date,
    default: Date.now(),
  })
  rankSyncedAt?: Date;

  @Prop({
    default: null,
  })
  accountId?: string;

  @Prop({
    default: null,
  })
  nickname?: string;

  @Prop({
    default: null,
  })
  isListed?: boolean;

  @Prop({
    default: null,
  })
  roomType?: string;

  @Prop({
    default: null,
  })
  areaSquareFeet?: number;

  @Prop({
    default: null,
  })
  timezone?: string;

  @Prop({
    default: null,
  })
  netIncomeFormula?: string;

  @Prop({
    default: null,
  })
  commissionFormula?: string;

  @Prop({
    default: null,
  })
  active?: boolean;

  @Prop({
    type: {
      airbnb: { type: String },
      airbnbWeekend: { type: String },
      airbnbWeekdays: { type: String },
      airbnbFlexible: { type: String },
      airbnbLooseFilters: { type: String },
    },
    default: null,
  })
  scrapeSearchFilterUrls?: {
    airbnb?: string;
    airbnbWeekend?: string;
    airbnbWeekdays?: string;
    airbnbFlexible?: string;
    airbnbLooseFilters?: string;
  };

  // Not found
  @Prop({
    default: null,
  })
  commissionTaxPrecentage?: number;

  // Not found
  @Prop({
    default: null,
  })
  isVirtual?: boolean;

  // Not found
  @Prop({
    default: null,
  })
  bedType?: string;

  // New fields in camel case
  @Prop({
    type: Number,
    default: null,
  })
  unblockFutureMonthsStart?: number;

  @Prop({
    type: Boolean,
    default: null,
  })
  autoOpenFutureDates?: boolean;

  @Prop({
    type: Number,
    default: 1,
  })
  cityWeight?: number;

  @Prop({
    type: Number,
    default: null,
  })
  internalCleaningCost?: number;

  @Prop({
    type: Number,
    default: null,
  })
  listedCleaningCost?: number;

  @Prop(String)
  clusterId?: string;

  @Prop()
  buildingName?: string;
}

// Create the schema first
const ListingSchema = SchemaFactory.createForClass(Listing);

// Add the virtual field after the schema is created
ListingSchema.virtual('parentListing', {
  ref: 'Listing', // Reference the same model
  localField: 'parentExternalId', // Field in this schema
  foreignField: 'externalListingId', // Field in the referenced schema
  justOne: true, // Return a single document (not an array)
});

export { ListingSchema };
