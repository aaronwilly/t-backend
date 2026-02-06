// create-custom-hyatus.dto.ts
import { IsString, IsOptional, IsNotEmpty } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateCustomHyatusDto {
  @ApiProperty({
    description: 'Multi-unit property ID',
    example: 'MU123456',
  })
  @IsString()
  @IsNotEmpty()
  multiUnitId: string;

  @ApiProperty({
    description: 'Optional comments for the block',
    example: 'GPT Pricing adjustment period',
    required: false,
  })
  @IsString()
  @IsOptional()
  comments?: string;
}
