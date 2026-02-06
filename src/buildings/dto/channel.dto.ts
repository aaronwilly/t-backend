import {
  IsString,
  IsOptional,
  MaxLength,
  IsInt,
  Min,
  Max,
} from 'class-validator';

export class CreateChannelDto {
  @IsString()
  @IsOptional()
  @MaxLength(30)
  channel_name?: string;

  @IsString()
  @IsOptional()
  @MaxLength(100)
  review_url?: string;

  @IsString()
  @IsOptional()
  @MaxLength(255)
  creator_channel_map?: string;

  @IsString()
  @IsOptional()
  @MaxLength(100)
  email_channel_piece?: string;

  @IsString()
  @IsOptional()
  @MaxLength(45)
  email_channel_piece_2?: string;

  @IsInt()
  @IsOptional()
  @Min(-128)
  @Max(127)
  special_call?: number;

  @IsInt()
  @IsOptional()
  priority?: number;

  @IsString()
  @IsOptional()
  @MaxLength(245)
  messaging_url_base?: string;

  @IsInt()
  @IsOptional()
  start_rating_max?: number;

  @IsInt()
  @IsOptional()
  guest_review_expiration?: number;

  @IsInt()
  @IsOptional()
  post_guest_review_min_sentiment?: number;
}

export class UpdateChannelDto {
  @IsString()
  @IsOptional()
  @MaxLength(30)
  channel_name?: string;

  @IsString()
  @IsOptional()
  @MaxLength(100)
  review_url?: string;

  @IsString()
  @IsOptional()
  @MaxLength(255)
  creator_channel_map?: string;

  @IsString()
  @IsOptional()
  @MaxLength(100)
  email_channel_piece?: string;

  @IsString()
  @IsOptional()
  @MaxLength(45)
  email_channel_piece_2?: string;

  @IsInt()
  @IsOptional()
  @Min(-128)
  @Max(127)
  special_call?: number;

  @IsInt()
  @IsOptional()
  priority?: number;

  @IsString()
  @IsOptional()
  @MaxLength(245)
  messaging_url_base?: string;

  @IsInt()
  @IsOptional()
  start_rating_max?: number;

  @IsInt()
  @IsOptional()
  guest_review_expiration?: number;

  @IsInt()
  @IsOptional()
  post_guest_review_min_sentiment?: number;
}
