import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, IsNumber, Min, Max } from 'class-validator';

export class UpdateMessageTemplateDto {
  @ApiProperty({
    description: 'Template name',
    example: 'Welcome Message Updated',
    required: false,
  })
  @IsOptional()
  @IsString()
  template_name?: string;

  @ApiProperty({
    description: 'Message subject',
    example: 'Updated Welcome to your stay',
    required: false,
  })
  @IsOptional()
  @IsString()
  subject?: string;

  @ApiProperty({
    description: 'Message content',
    example: 'Thank you for choosing us. We hope you enjoy your stay...',
    required: false,
  })
  @IsOptional()
  @IsString()
  message?: string;

  @ApiProperty({
    description: 'Whether to send as SMS (1 for SMS, 0 for email)',
    example: 1,
    required: false,
    minimum: 0,
    maximum: 1,
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  send_as_sms?: number;

  @ApiProperty({
    description: 'Message category',
    example: 'welcome',
    required: false,
  })
  @IsOptional()
  @IsString()
  message_category?: string;

  @ApiProperty({
    description: 'Message type',
    example: 'automated',
    required: false,
  })
  @IsOptional()
  @IsString()
  message_type?: string;

  @ApiProperty({
    description: 'Email override flag',
    example: false,
    required: false,
  })
  @IsOptional()
  email_override?: boolean;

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
