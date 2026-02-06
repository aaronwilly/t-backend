import {
  IsString,
  IsOptional,
  IsArray,
  IsNumber,
  Min,
  Max,
  IsEnum,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { FactLevel } from '../schemas/fact.schema';

export class QueryFactsByIdsDto {
  @ApiPropertyOptional({
    description: 'Fact IDs to filter facts by',
    example: ['1', '2', '3'],
    isArray: true,
  })
  @IsArray()
  @IsString({ each: true })
  @Transform(({ value }) => {
    if (Array.isArray(value)) {
      return value; // Already an array
    }
    return typeof value === 'string' ? value.split(',') : []; // Split if it's a comma-separated string
  })
  @IsOptional()
  factIds?: string[];

  @ApiPropertyOptional({
    description:
      'Level of the fact (city, building, multiunit, listing, global)',
    example: FactLevel.CITY,
    enum: FactLevel,
  })
  @IsEnum(FactLevel)
  @IsOptional()
  level?: FactLevel;

  @ApiPropertyOptional({
    description: 'ID for the specified level',
    example:
      'city: new-haven, building: Aura, multiunit: 2789103, listing: NH514A',
  })
  @IsString()
  @IsOptional()
  id?: string;

  @ApiPropertyOptional({
    description: 'Search text for the specified level',
    example: 'new-haven',
  })
  @IsString()
  @IsOptional()
  searchText?: string;

  @ApiPropertyOptional({
    description: 'Limit number of results',
    example: 50,
    default: 100,
  })
  @IsNumber()
  @Min(1)
  @Max(500)
  @IsOptional()
  @Type(() => Number)
  limit?: number;

  @ApiPropertyOptional({
    description: 'Skip number of results for pagination',
    example: 0,
    default: 0,
  })
  @IsNumber()
  @Min(0)
  @IsOptional()
  @Type(() => Number)
  skip?: number;
}
