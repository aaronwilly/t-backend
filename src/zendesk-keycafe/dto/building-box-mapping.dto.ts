import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsArray,
  IsNotEmpty,
  IsNumber,
} from 'class-validator';

export class CreateBuildingBoxMappingDto {
  @ApiProperty({ example: 'Building A', description: 'Name of the building' })
  @IsString()
  @IsNotEmpty()
  building_name: string;

  @ApiProperty({ example: 'box123', description: 'Box ID to assign' })
  @IsString()
  @IsNotEmpty()
  box_id: string;

  @ApiProperty({ example: 'Storage Box A', description: 'Name of the box' })
  @IsString()
  @IsNotEmpty()
  box_name: string;

  @ApiProperty({ example: 'SB-001', description: 'Label of the box' })
  @IsString()
  @IsNotEmpty()
  box_label: string;
}

export class UpdateBuildingBoxMappingDto {
  @ApiProperty({
    example: 'Building A Updated',
    description: 'Updated name of the building',
    required: false,
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  building_name?: string;

  @ApiProperty({
    example: 'Updated Box Name',
    description: 'Updated name of the box',
    required: false,
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  box_name?: string;

  @ApiProperty({
    example: 'SB-002',
    description: 'Updated label of the box',
    required: false,
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  box_label?: string;
}

export class AssignBoxToBuildingDto {
  @ApiProperty({ example: 'Building A', description: 'Name of the building' })
  @IsString()
  @IsNotEmpty()
  building_name: string;

  @ApiProperty({ example: 'box123', description: 'Box ID to assign' })
  @IsString()
  @IsNotEmpty()
  box_id: string;
}

export class BulkAssignBoxesDto {
  @ApiProperty({ example: 'Building A', description: 'Name of the building' })
  @IsString()
  @IsNotEmpty()
  building_name: string;

  @ApiProperty({
    example: ['box1', 'box2', 'box3'],
    description: 'Array of box IDs to assign',
  })
  @IsArray()
  @IsString({ each: true })
  box_ids: string[];
}

// Response DTOs for the new box structure
export class BinDto {
  @ApiProperty({
    example: 'bin123',
    description: 'Unique identifier for the bin',
  })
  bin_id: string;

  @ApiProperty({ example: 1, description: 'Bin number within the box' })
  bin_number: number;

  @ApiProperty({ example: 'B-001', description: 'Label of the bin' })
  bin_label: string;

  @ApiProperty({ example: false, description: 'Whether the bin is full' })
  is_full: boolean;
}

export class BoxDto {
  @ApiProperty({
    example: 'box123',
    description: 'Unique identifier for the box',
  })
  box_id: string;

  @ApiProperty({ example: 'Storage Box A', description: 'Name of the box' })
  box_name: string;

  @ApiProperty({ example: 'SB-001', description: 'Label of the box' })
  box_label: string;

  @ApiProperty({ example: 'SN123456', description: 'Serial number of the box' })
  serial_number: string;

  @ApiProperty({ type: [BinDto], description: 'Array of bins in the box' })
  bins: BinDto[];

  @ApiProperty({ example: 10, description: 'Total number of bins in the box' })
  total_bins: number;

  @ApiProperty({
    example: 7,
    description: 'Number of available bins in the box',
  })
  available_bins: number;
}
