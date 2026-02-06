import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsArray, IsOptional } from 'class-validator';

export class UpdateBuildingParkingSpotsDto {
  @ApiProperty({
    description: 'Building name',
    example: 'Building A',
  })
  @IsString()
  @IsNotEmpty()
  buildingName: string;

  @ApiProperty({
    description:
      'Array of valid parking spot numbers/identifiers for this building',
    example: ['P1', 'P2', 'P3', '101', '102', 'A-1', 'A-2'],
    type: [String],
  })
  @IsArray()
  @IsString({ each: true })
  validParkingSpots: string[];
}

export class GetBuildingParkingSpotsResponseDto {
  @ApiProperty({
    description: 'Building name',
    example: 'Building A',
  })
  buildingName: string;

  @ApiPropertyOptional({
    description: 'Array of valid parking spot numbers',
    example: ['P1', 'P2', 'P3', '101', '102'],
    type: [String],
  })
  validParkingSpots: string[] | null;

  @ApiProperty({
    description: 'Number of apartments using parking spots from this building',
    example: 15,
  })
  apartmentsUsingParking: number;

  @ApiPropertyOptional({
    description: 'List of parking spots currently in use',
    example: ['P1', 'P2', '101'],
    type: [String],
  })
  parkingSpotsInUse: string[];
}
