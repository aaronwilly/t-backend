import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsNumber,
  Min,
  Max,
  IsNotEmpty,
  IsOptional,
} from 'class-validator';

export class CreateMessageTemplateDto {
  @ApiProperty({
    description: 'Template name',
    example: 'Welcome Message',
    required: true,
  })
  @IsNotEmpty()
  @IsString()
  template_name: string;

  @ApiProperty({
    description: 'Message subject',
    example: 'Welcome to your stay',
    required: true,
  })
  @IsNotEmpty()
  @IsString()
  subject: string;

  @ApiProperty({
    description: 'Message content',
    example: 'Thank you for choosing us. We hope you enjoy your stay...',
    required: true,
  })
  @IsNotEmpty()
  @IsString()
  message: string;

  @ApiProperty({
    description: 'Whether to send as SMS (1 for SMS, 0 for email)',
    example: 1,
    required: true,
    minimum: 0,
    maximum: 1,
  })
  @IsNumber()
  @Min(0)
  @Max(1)
  send_as_sms: number;

  @ApiProperty({
    description: 'Message category',
    example: 'welcome',
    required: true,
  })
  @IsNotEmpty()
  @IsString()
  message_category: string;

  @ApiProperty({
    description: 'Message type',
    example: 'automated',
    required: true,
  })
  @IsNotEmpty()
  @IsString()
  message_type: string;

  @ApiProperty({
    description: 'Email override flag',
    example: false,
    required: false,
    default: false,
  })
  @IsOptional()
  email_override?: boolean = false;

  @ApiProperty({
    description:
      'List of multi-unit IDs (comma-separated string or JSON array string)',
    example: '4020814,4020815',
    required: false,
  })
  @IsOptional()
  @IsString()
  multiunit_ids?: string;
}
