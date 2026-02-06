import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type BuildingBoxMappingDocument = BuildingBoxMapping & Document;

@Schema({ timestamps: true })
export class BuildingBoxMapping {
  @Prop({ required: true })
  building_name: string;

  @Prop({ required: true, unique: true })
  box_id: string;

  @Prop({ required: true })
  box_name: string;

  @Prop({ required: true })
  box_label: string;
}

export const BuildingBoxMappingSchema =
  SchemaFactory.createForClass(BuildingBoxMapping);

// Create compound index to ensure one box can only be assigned to one building at a time
BuildingBoxMappingSchema.index({ box_id: 1 }, { unique: true });
