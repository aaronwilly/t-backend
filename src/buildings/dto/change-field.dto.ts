import { IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class UpdateTableFieldDto {
  @IsString()
  @IsIn(['buildings', 'multiunit_attributes', 'cities'])
  table: string;

  @IsString()
  field: string;

  @IsNotEmpty()
  value: any;

  @IsOptional()
  identifier?: string | number;
}
