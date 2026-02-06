import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsArray } from 'class-validator';

export class GetDepartureCleanTasksDto {
  @ApiProperty({
    description: 'Array of multi-unit external listing IDs',
    example: ['NH301P', 'NH302P'],
    type: [String],
  })
  @IsArray()
  @IsString({ each: true })
  multiUnitIds: string[];

  @ApiProperty({
    description: 'Start date for task search (YYYY-MM-DD)',
    example: '2024-01-01',
  })
  @IsString()
  start: string;

  @ApiProperty({
    description: 'End date for task search (YYYY-MM-DD)',
    example: '2024-01-31',
  })
  @IsString()
  end: string;
}
