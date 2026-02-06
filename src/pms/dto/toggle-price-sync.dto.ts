import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class TogglePriceSyncDto {
  @ApiProperty({
    description: 'Listing ID',
    example: '345345435',
    required: true,
  })
  @IsString()
  listingId: string;
}
