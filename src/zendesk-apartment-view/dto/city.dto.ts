import { ApiProperty } from '@nestjs/swagger';

export class CityDto {
  @ApiProperty()
  label: string;

  @ApiProperty()
  value: string;
}
