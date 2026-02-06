import { IsString, IsOptional, IsArray, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class MessageDto {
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

export class CreateConversationDto {
  @IsString()
  @IsOptional()
  title?: string;

  @ValidateNested()
  @Type(() => MessageDto)
  message: MessageDto;
}
