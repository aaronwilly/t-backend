import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { UserResponseDto } from './user-response.dto';

export class TeamResponseDto {
  @ApiProperty({
    description: 'Team ID',
    example: '60d5ec9af682727a6ac4b5e2',
  })
  _id: string;

  @ApiProperty({
    description: 'Team name',
    example: 'Marketing Team',
  })
  name: string;

  @ApiPropertyOptional({
    description: 'Team description',
    example: 'Team responsible for marketing activities',
  })
  description?: string;

  @ApiProperty({
    description: 'Team owner',
    type: UserResponseDto,
  })
  @Type(() => UserResponseDto)
  owner: UserResponseDto;

  @ApiProperty({
    description: 'Team members',
    type: [UserResponseDto],
  })
  @Type(() => UserResponseDto)
  members: UserResponseDto[];

  @ApiProperty({
    description: 'Team active status',
    example: true,
  })
  active: boolean;

  @ApiProperty({
    description: 'Team creation date',
    example: '2023-01-01T00:00:00.000Z',
  })
  createdAt: Date;

  @ApiProperty({
    description: 'Team last update date',
    example: '2023-01-01T00:00:00.000Z',
  })
  updatedAt: Date;
}
