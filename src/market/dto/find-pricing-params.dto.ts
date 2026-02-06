import {
  IsArray,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  ValidateIf,
  IsJSON,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';

export class FindPricingParamsDto {
  @ApiPropertyOptional({ description: 'Property ID' })
  @IsOptional()
  @IsString()
  propertId?: string;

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

  @ApiPropertyOptional({ description: 'Title' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: 'Property IDs',
    isArray: true,
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Transform(({ value }) => {
    if (Array.isArray(value)) {
      return value; // Already an array
    }
    return typeof value === 'string' ? value.split(',') : []; // Split if it's a comma-separated string
  })
  propertyIds?: string;

  @ApiPropertyOptional({
    description: 'Filters',
    isArray: true,
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Transform(({ value }) => {
    if (Array.isArray(value)) {
      return value; // Already an array
    }
    return typeof value === 'string' ? value.split(',') : []; // Split if it's a comma-separated string
  })
  filters?: string;
}

export class FindPriceParamsDto {
  @ApiProperty()
  @IsString()
  param: string;

  @ApiProperty()
  @IsObject()
  properties: {
    default: any;
    neighborhoods?: any;
    listings?: any;
  };
}

export class CreatePriceParamsDto {
  @ApiProperty()
  @IsString()
  param: string;

  @ApiProperty()
  @IsString()
  paramClass: string;

  @ApiPropertyOptional({
    description:
      'Val for price param - can be a number or JSON string for date ranges',
    examples: {
      number: 10,
      jsonString: '[{"start": "2025-05-27", "end": "2025-05-31", "adj": 2}]',
    },
  })
  @IsOptional()
  @ValidateIf((o) => typeof o.val === 'string')
  @IsString()
  @ValidateIf((o) => typeof o.val === 'string' && o.val.trim().startsWith('['))
  @IsJSON({ message: 'When val is a JSON string, it must be valid JSON' })
  @ValidateIf((o) => typeof o.val === 'number')
  @IsNumber()
  @Transform(({ value }) => {
    // If it's already a number, keep it as a number
    if (typeof value === 'number') {
      return value;
    }
    // If it's a string that looks like a number, convert it
    if (typeof value === 'string' && !value.trim().startsWith('[')) {
      const num = Number(value);
      return isNaN(num) ? value : num;
    }
    // Otherwise, keep it as a string (for JSON)
    return value;
  })
  val?: number | string = 10;
}

export class UpdatePriceParamDto {
  @ApiProperty()
  @IsString()
  param: string;

  @ApiPropertyOptional({
    description:
      'Val for price param - can be a number or JSON string for date ranges',
    examples: {
      number: 10,
      jsonString: '[{"start": "2025-05-27", "end": "2025-05-31", "adj": 2}]',
    },
  })
  @IsOptional()
  @ValidateIf((o) => typeof o.val === 'string')
  @IsString()
  @ValidateIf((o) => typeof o.val === 'string' && o.val.trim().startsWith('['))
  @IsJSON({ message: 'When val is a JSON string, it must be valid JSON' })
  @ValidateIf((o) => typeof o.val === 'number')
  @IsNumber()
  @Transform(({ value }) => {
    // If it's already a number, keep it as a number
    if (typeof value === 'number') {
      return value;
    }
    // If it's a string that looks like a number, convert it
    if (typeof value === 'string' && !value.trim().startsWith('[')) {
      const num = Number(value);
      return isNaN(num) ? value : num;
    }
    // Otherwise, keep it as a string (for JSON)
    return value;
  })
  val?: number | string = 10;
}

// Additional DTO for type safety when working with date ranges
export class DateRangeDto {
  @ApiProperty({ description: 'Start date in YYYY-MM-DD format' })
  @IsString()
  start: string;

  @ApiProperty({ description: 'End date in YYYY-MM-DD format' })
  @IsString()
  end: string;

  @ApiProperty({ description: 'Adjustment value' })
  @IsNumber()
  adj: number;
}

// Helper type for better type safety
export type PriceParamValue = number | string | DateRangeDto[];
