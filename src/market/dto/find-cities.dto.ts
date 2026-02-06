import { IsInt, IsOptional, IsString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class FindCitiesParamsDto {
  @ApiPropertyOptional({ description: 'Title' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'Page number', default: 1 })
  @IsOptional()
  @IsInt()
  @Type(() => Number)
  page?: number = 1;

  @ApiPropertyOptional({ description: 'Number of items per page', default: 10 })
  @IsOptional()
  @IsInt()
  @Type(() => Number)
  limit?: number = 10;
}
export class FindCitiesDto {
  @ApiPropertyOptional({ description: 'City' })
  @IsOptional()
  @IsString()
  city?: string;

  @ApiProperty({ description: 'ID' })
  @IsString()
  _id: string;

  @ApiPropertyOptional({ description: 'Country' })
  @IsOptional()
  @IsString()
  country?: string;
}

export class FindCitiesResponseDto {
  @ApiProperty({ description: 'Cities', type: [FindCitiesDto] })
  data: FindCitiesDto[];

  @ApiProperty({ description: 'Total number of cities' })
  total: number;

  @ApiProperty({ description: 'Current page' })
  page: number;

  @ApiProperty({ description: 'Number of items per page' })
  limit: number;

  @ApiProperty({ description: 'Total number of pages' })
  totalPages: number;

  @ApiProperty({ description: 'Total number of items' })
  totalItems: number;
}

export class UpdateCityBodyDto {
  @ApiPropertyOptional({
    description: 'Price Labs ID',
    example: '2323423',
    required: false,
  })
  @IsString()
  @IsOptional()
  pricelabsId?: string;

  @ApiPropertyOptional({
    description: 'Beyond Pricing ID',
    example: '2323423',
    required: false,
  })
  @IsString()
  @IsOptional()
  beyondPricingId?: string;
}
