import { IsOptional, IsArray, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class UpdateRequirementFulfillmentDto {
  @ApiProperty({
    description: 'The actual value provided (boolean, string, number, etc.)',
    required: false,
  })
  @IsOptional()
  value?: any;

  @ApiProperty({
    description: 'Array of attachment URLs for photo requirements',
    type: [String],
    required: false,
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  attachment_urls?: string[];
}
