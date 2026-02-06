import { ApiProperty } from '@nestjs/swagger';

export class UserOptionDto {
  @ApiProperty({
    description: 'Display label for the user',
    example: 'john_doe (john@example.com) [admin]',
  })
  label: string;

  @ApiProperty({
    description: 'User ID value',
    example: '507f1f77bcf86cd799439011',
  })
  value: string;

  @ApiProperty({
    description: 'Array of city names the user has access to',
    example: ['Montreal', 'Toronto', 'Vancouver'],
    type: [String],
    required: false,
  })
  cities?: string[];

  @ApiProperty({
    description: 'Preferred language code for the user (e.g. "en", "es")',
    required: false,
    nullable: true,
    example: 'en',
  })
  preferred_language?: string;
}
