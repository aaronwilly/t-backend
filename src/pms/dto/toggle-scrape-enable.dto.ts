import { ApiProperty } from '@nestjs/swagger';

export class ToggleScrapeEnableDto {
  @ApiProperty({
    description: 'ID of the listing to toggle scrape enable for',
    type: String,
  })
  listingId: string;
}
