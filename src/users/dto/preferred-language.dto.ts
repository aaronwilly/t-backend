import { ApiProperty } from '@nestjs/swagger';

export class PreferredLanguageDto {
  @ApiProperty({
    description: 'Language code (BCP-47 subset), e.g. "en", "es"',
  })
  language: string;

  @ApiProperty({
    description:
      'Language name localized to the requested target (e.g. English)',
  })
  name: string;
}
