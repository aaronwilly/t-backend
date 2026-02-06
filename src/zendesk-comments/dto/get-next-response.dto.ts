import { IsOptional, IsString, IsBoolean } from 'class-validator';

export class GetNextResponseQueryDto {
  @IsOptional()
  @IsString()
  reservation_id?: string;

  @IsOptional()
  @IsString()
  internal_name?: string;

  @IsOptional()
  @IsBoolean()
  search_facts?: boolean = true;

  @IsOptional()
  @IsBoolean()
  force_regenerate?: boolean = false;
}

export class GetNextResponseResponseDto {
  success: boolean;
  next_response?: string;
  generated_at?: Date;
  was_cached: boolean;
  message?: string;
}
