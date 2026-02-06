import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsOptional,
  IsString,
  ArrayUnique,
  IsNumber,
} from 'class-validator';

export class CreateUserDto {
  @ApiProperty({ description: 'User ID to create (must be unique)' })
  @IsString()
  user_id: string;

  @ApiPropertyOptional({ description: 'User notes' })
  @IsOptional()
  @IsString()
  user_notes?: string;

  @ApiPropertyOptional({
    description: 'Initial linked contact_info IDs',
    type: [Number],
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsNumber({}, { each: true })
  contact_info_ids?: number[];

  @ApiPropertyOptional({ description: 'Is user banned' })
  @IsOptional()
  @IsBoolean()
  is_banned?: boolean;

  @ApiPropertyOptional({ description: 'Is friends or family' })
  @IsOptional()
  @IsBoolean()
  is_friends_family?: boolean;

  @ApiPropertyOptional({ description: 'SMS opt-out flag' })
  @IsOptional()
  @IsBoolean()
  sms_opt_out_user?: boolean;
}
