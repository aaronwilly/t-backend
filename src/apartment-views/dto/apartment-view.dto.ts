import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';
import { Type } from 'class-transformer';

export class ApartmentFilterConditionDto {
  @ApiProperty({
    description: 'Field to filter on',
    example: 'subcategory',
  })
  @IsString()
  field: string;

  @ApiProperty({
    description: 'Operator for the filter (e.g. eq, in, lt, gt)',
    example: 'in',
  })
  @IsString()
  operator: string;

  @ApiProperty({
    description: 'Value for the filter (could be scalar, array, or object)',
    example: {},
  })
  value: any;
}

export class CreateApartmentViewDto {
  @ApiProperty({
    description: 'Name of the apartment view',
    example: 'Default Apartments View',
  })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiPropertyOptional({
    description: 'Description of the view',
    example: 'Main listing view for Denver 2BR units',
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    description: 'Array of filters that define this view',
    type: () => [ApartmentFilterConditionDto],
    example: [
      {
        field: 'subcategory',
        operator: 'in',
        value: {},
      },
    ],
  })
  @IsOptional()
  filters?: ApartmentFilterConditionDto[];

  @ApiPropertyOptional({
    description: 'Default sort field for this view',
    example: 'string',
  })
  @IsOptional()
  @IsString()
  default_sort_field?: string;

  @ApiPropertyOptional({
    description: 'Default sort order for this view',
    enum: ['ASC', 'DESC'],
    example: 'DESC',
  })
  @IsOptional()
  @IsEnum(['ASC', 'DESC'])
  default_sort_order?: 'ASC' | 'DESC';

  @ApiPropertyOptional({
    description: 'Related page id (if this view is bound to a specific page)',
    example: 0,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  page_id?: number;
}

export class UpdateApartmentViewDto {
  @ApiPropertyOptional({
    description: 'Name of the apartment view',
    example: 'Updated Apartments View Name',
  })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({
    description: 'Description of the view',
    example: 'Updated description for this view',
  })
  @IsOptional()
  @IsString()
  description?: string | null;

  @ApiPropertyOptional({
    description: 'Array of filters that define this view',
    type: () => [ApartmentFilterConditionDto],
    example: [
      {
        field: 'subcategory',
        operator: 'in',
        value: {},
      },
    ],
  })
  @IsOptional()
  filters?: ApartmentFilterConditionDto[];

  @ApiPropertyOptional({
    description: 'Default sort field for this view',
    example: 'price',
  })
  @IsOptional()
  @IsString()
  default_sort_field?: string | null;

  @ApiPropertyOptional({
    description: 'Default sort order for this view',
    enum: ['ASC', 'DESC'],
    example: 'DESC',
  })
  @IsOptional()
  @IsEnum(['ASC', 'DESC'])
  default_sort_order?: 'ASC' | 'DESC' | null;

  @ApiPropertyOptional({
    description: 'Related page id (if this view is bound to a specific page)',
    example: 2,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  page_id?: number | null;
}
