import { ApiProperty } from '@nestjs/swagger';
import { IsArray, IsString, ArrayNotEmpty } from 'class-validator';

export class AssignCitiesDto {
  @ApiProperty({
    description: 'Array of city names to assign to the user',
    example: ['Montreal', 'Toronto', 'Vancouver'],
    required: true,
    type: [String],
  })
  @IsArray()
  @ArrayNotEmpty({ message: 'Cities array cannot be empty' })
  @IsString({ each: true, message: 'Each city must be a string' })
  cities: string[];
}

export class AssignCitiesResponseDto {
  @ApiProperty({
    description: 'Success message',
    example: 'Cities assigned successfully',
  })
  message: string;

  @ApiProperty({
    description: 'User ID',
    example: '507f1f77bcf86cd799439011',
  })
  userId: string;

  @ApiProperty({
    description: 'Assigned cities',
    example: ['Montreal', 'Toronto', 'Vancouver'],
    type: [String],
  })
  cities: string[];

  @ApiProperty({
    description: 'Timestamp of the assignment',
    example: '2025-11-18T12:00:00.000Z',
  })
  assignedAt: string;
}
