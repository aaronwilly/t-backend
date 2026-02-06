import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, HydratedDocument } from 'mongoose';

export type RankHistoryDocument = HydratedDocument<RankHistory>;

@Schema({
  timestamps: true, // This automatically adds createdAt and updatedAt
})
export class RankHistory extends Document {
  @Prop({ required: true, index: true })
  externalListingId: string;

  @Prop({ required: true })
  rank: number;

  @Prop({ required: true })
  page: number;

  @Prop({ required: true })
  price: number;

  @Prop({ required: true })
  url: string;

  @Prop({ required: true })
  priceString: string;

  // Add these for TypeScript type safety
  createdAt: Date;
  updatedAt: Date;
}

export const RankHistorySchema = SchemaFactory.createForClass(RankHistory);

// Add compound index for better query performance
RankHistorySchema.index({ externalListingId: 1, createdAt: -1 });
