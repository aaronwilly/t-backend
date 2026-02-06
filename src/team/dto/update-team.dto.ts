import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsArray,
  IsOptional,
  IsMongoId,
  IsBoolean,
} from 'class-validator';

export class UpdateTeamDto {
  @ApiPropertyOptional({
    description: 'Team name',
    example: 'Marketing Team',
  })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({
    description: 'Team description',
    example: 'Team responsible for marketing activities',
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    description: 'Team members (user IDs)',
    example: ['60d5ec9af682727a6ac4b5e2', '60d5ecb2f682727a6ac4b5e3'],
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsMongoId({ each: true })
  members?: string[];

  @ApiPropertyOptional({
    description: 'Team active status',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
