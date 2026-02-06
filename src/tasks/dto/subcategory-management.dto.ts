import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsNumber } from 'class-validator';

export class UpdateSubcategoryDto {
  @ApiProperty({ description: 'Current subcategory name to update' })
  @IsString()
  @IsNotEmpty()
  oldName: string;

  @ApiProperty({ description: 'New subcategory name' })
  @IsString()
  @IsNotEmpty()
  newName: string;
}

export class SubcategoryInfoDto {
  @ApiProperty({ description: 'Subcategory name' })
  @IsString()
  name: string;

  @ApiProperty({ description: 'Number of tasks using this subcategory' })
  @IsNumber()
  taskCount: number;
}

export class SubcategoriesListDto {
  @ApiProperty({
    description: 'List of subcategories with task counts',
    type: [SubcategoryInfoDto],
  })
  subcategories: SubcategoryInfoDto[];

  @ApiProperty({ description: 'Total number of unique subcategories' })
  total: number;
}

export class DeleteSubcategoryDto {
  @ApiProperty({ description: 'Subcategory name to delete' })
  @IsString()
  @IsNotEmpty()
  name: string;
}
