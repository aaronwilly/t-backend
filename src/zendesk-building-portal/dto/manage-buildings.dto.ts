import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsEmail,
  IsArray,
  ArrayMinSize,
} from 'class-validator';

export class AssignBuildingsDto {
  @ApiProperty({ description: 'User email', example: 'user@example.com' })
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiProperty({
    description: 'Array of building names to assign',
    example: ['Parkside', 'Pierpont', 'Aura', 'Maddox', 'Mason'],
    type: [String],
  })
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  buildings: string[];
}

export class UserBuildingsResponseDto {
  @ApiProperty({ description: 'User email' })
  email: string;

  @ApiProperty({
    description: 'Array of assigned building names',
    type: [String],
  })
  buildings: string[];

  @ApiProperty({ description: 'Success message' })
  message: string;
}
