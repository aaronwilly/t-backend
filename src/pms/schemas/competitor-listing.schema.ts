import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export interface CompetitorListingHistory {
  rank: number;
  page: number;
  price: number;
  createdAt: Date;
}

export type CompetitorListingDocument = CompetitorListing & Document;

@Schema({ timestamps: true })
export class CompetitorListing {
  @Prop({ required: true })
  listingUrl: string;

  @Prop({ required: true })
  targetListingUrl: string;

  @Prop({ default: 1 })
  score: number;

  @Prop({
    type: [
      {
        rank: { type: Number, required: true },
        page: { type: Number, required: true },
        price: { type: Number },
        createdAt: { type: Date, required: true },
      },
    ],
    default: [],
  })
  history: CompetitorListingHistory[];

  // Add these getters for easy access to latest data
  @Prop({ type: Number })
  get latestRank(): number {
    return this.history[this.history.length - 1]?.rank;
  }

  @Prop({ type: Number })
  get latestPage(): number {
    return this.history[this.history.length - 1]?.page;
  }

  @Prop({ type: Number })
  get latestPrice(): number {
    return this.history[this.history.length - 1]?.price;
  }
}

export const CompetitorListingSchema =
  SchemaFactory.createForClass(CompetitorListing);

// Create a compound index on listingUrl and targetListingUrl to ensure uniqueness
CompetitorListingSchema.index(
  { listingUrl: 1, targetListingUrl: 1 },
  { unique: true },
);
