// dto/fsp-pricing.dto.ts

import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNumber, IsDateString } from 'class-validator';
import { Type } from 'class-transformer';

export class GetFspPricingDto {
  @ApiProperty({
    description: 'Property ID',
    example: 'PROP123',
  })
  @IsString()
  propertyId: string;

  @ApiProperty({
    description: 'Start date of the stay',
    example: '2025-06-01',
  })
  @IsDateString()
  startDate: string;

  @ApiProperty({
    description: 'Length of stay in days',
    example: 3,
  })
  @IsNumber()
  @Type(() => Number)
  los: number;
}

export class FspMeltedPriceResponseDto {
  @ApiProperty({
    description: 'Price from fspPricingMelted table',
    example: 150.5,
  })
  price: number;

  @ApiProperty({
    description: 'Reconstructed price',
    example: 148.75,
  })
  reconstructedPrice: number;

  @ApiProperty({
    description: 'Resolved price',
    example: 150.5,
  })
  resolvedPrice: number;
}

export class NightlyPriceDto {
  @ApiProperty({
    description: 'Date',
    example: '2025-06-01',
  })
  date: string;

  @ApiProperty({
    description: 'Nightly price',
    example: 50.5,
  })
  price: number;
}

export class FspNightlyTotalResponseDto {
  @ApiProperty({
    description: 'Total price for the stay',
    example: 451.5,
  })
  totalPrice: number;

  @ApiProperty({
    description: 'Individual nightly prices',
    type: [NightlyPriceDto],
  })
  nightlyPrices: NightlyPriceDto[];
}

// export class FspPricingComparisonResponseDto {
//   @ApiProperty({
//     description: 'Melted price data',
//     type: FspMeltedPriceResponseDto,
//     nullable: true,
//   })
//   meltedPrice: FspMeltedPriceResponseDto | null;

//   @ApiProperty({
//     description: 'Nightly total data',
//     type: FspNightlyTotalResponseDto,
//     nullable: true,
//   })
//   nightlyTotal: FspNightlyTotalResponseDto | null;

//   @ApiProperty({
//     description: 'Whether the prices match',
//     example: true,
//   })
//   priceMatch: boolean;
// }
