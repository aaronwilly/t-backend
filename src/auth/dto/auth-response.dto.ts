import { ApiProperty } from '@nestjs/swagger';

export class AuthResponseDto {
  @ApiProperty({
    description: 'JWT access token for the user',
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
  })
  accessToken: string;

  @ApiProperty({
    description: 'Email of the user',
    example: 'test10@gmail.com',
  })
  email: string;

  @ApiProperty({
    description: 'Username of the user',
    example: 'Tester',
  })
  username: string;

  @ApiProperty({
    description: 'Role of the user',
    example: 'Customer',
  })
  role: string;

  @ApiProperty({
    description: 'Preferred language code for the user (e.g. "en", "es")',
    required: false,
    nullable: true,
    example: 'en',
  })
  preferred_language?: string;
}
