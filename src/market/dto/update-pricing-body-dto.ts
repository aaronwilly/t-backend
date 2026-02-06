import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsArray,
  ValidateIf,
  IsJSON,
  IsBoolean,
  IsOptional,
  IsString,
  IsNumber,
} from 'class-validator';

export class UpdatePricingBodyDto {
  @ApiProperty({
    description: 'Param: field name',
    example: 'los_max_discount_length',
    required: true,
  })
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

  @ApiProperty({
    description: 'Update param notes',
    example: '10',
    required: false,
  })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiProperty({
    description: 'Param: field name',
    example: 'los_max_discount_length',
    required: true,
  })
  @IsString()
  param: string;
}
export class DeletePricingDto {
  @ApiProperty({
    description: 'paramClass: field name',
    example: 'gptpricing_default',
    required: true,
  })
  @IsString()
  paramClass: string;

  @ApiProperty({
    description: 'Param: field name',
    example: 'los_max_discount_length',
    required: true,
  })
  @IsString()
  param: string;
}
export class TriggerPricingDto {
  @ApiPropertyOptional({
    description: 'property id',
    example: '456546',
    required: true,
  })
  @IsOptional()
  @IsString()
  propertyId?: string;

  @ApiPropertyOptional({
    description: 'Apply daily pricing',
    example: true,
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  daily?: boolean;

  @ApiPropertyOptional({
    description: 'Apply stays pricing',
    example: true,
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  stays?: boolean;

  @ApiPropertyOptional({
    description: 'Apply Trigger Summary',
    example: true,
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  trigger_summary?: boolean;

  @ApiPropertyOptional({
    description: 'Push updated pricing to PMS',
    example: true,
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  push_to_pms?: boolean;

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
  propertyIds?: string[];

  @ApiPropertyOptional({
    description: 'Staging mode',
    example: false,
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  staging?: boolean;

  @ApiPropertyOptional({
    description: 'Run pricing in parallel',
    example: false,
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  parallel?: boolean;
}
