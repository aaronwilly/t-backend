import { IsString, IsArray, IsOptional, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class AddMessageDto {
  @IsString()
  id: string;

  @IsString()
  role: 'user' | 'assistant' | 'system' | 'tool';

  @IsString()
  @IsOptional()
  content?: string;

  @IsArray()
  @IsOptional()
  parts?: any[];
}

export class AddMessagesDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AddMessageDto)
  messages: AddMessageDto[];
}
