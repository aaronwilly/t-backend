import { ApiProperty } from '@nestjs/swagger';

class UnitDto {
  @ApiProperty()
  internalName: string;

  @ApiProperty({ required: false })
  unitNumber?: string;

  @ApiProperty({
    enum: [
      'Currently Occupied',
      'Checking Out',
      'Vacant',
      'Checking In',
      'Checking In and Out',
    ],
  })
  status: string;
}

class BuildingDto {
  @ApiProperty()
  name: string;

  @ApiProperty({ type: [UnitDto] })
  units: UnitDto[];
}

export class GroupedApartmentResponseDto {
  @ApiProperty()
  name: string;

  @ApiProperty({ type: [BuildingDto] })
  buildings: BuildingDto[];
}
