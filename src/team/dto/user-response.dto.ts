import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class UserResponseDto {
  @ApiProperty({
    description: 'User ID',
    example: '60d5ec9af682727a6ac4b5e2',
  })
  _id: string;

  @ApiProperty({
    description: 'Username',
    example: 'john.doe',
  })
  username: string;

  @ApiProperty({
    description: 'Email',
    example: 'john.doe@example.com',
  })
  email: string;

  @ApiProperty({
    description: 'User role',
    example: 'customer',
  })
  role: string;

  @ApiPropertyOptional({
    description: 'User logo',
    example: 'https://example.com/logo.png',
  })
  logo?: string;
}
