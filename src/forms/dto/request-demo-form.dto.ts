import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString } from 'class-validator';
import { IsOptional } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class RequestDemoFormDto {
  @ApiProperty({
    description: 'User email',
    example: 'test10@gmail.com',
    required: true,
  })
  @IsEmail({}, { message: 'Email must be a valid email address' })
  email: string;

  @ApiProperty({
    description: 'User first name',
    example: 'John',
    required: true,
  })
  @IsString({
    message: 'First name must be a string',
  })
  firstName: string;

  @ApiProperty({
    description: 'User last name',
    example: 'Doe',
    required: true,
  })
  @IsString({})
  lastName: string;

  @ApiProperty({
    description: 'Company name',
    example: 'Company Inc',
    required: false,
  })
  @IsString({})
  company: string;

  @ApiProperty({
    description: 'Message',
    example: 'I would like to request a demo',
    required: false,
  })
  @IsString({})
  message: string;

  @ApiProperty({
    description: 'Captcha token',
    example: '03AGdBq26g',
    required: false,
  })
  @IsString({})
  captchaValue: string;

  @ApiProperty({
    description:
      'Do you focus on multi-family apartments or single-family homes?',
    enum: [
      'ONLY_APARTMENTS',
      'MOSTLY_APARTMENTS',
      'ONLY_HOMES',
      'MOSTLY_HOMES',
    ],
    required: true,
  })
  focus: string;

  @ApiProperty({
    description: 'Is this a multi-unit property?',
    required: false,
  })
  multiUnit: boolean;
}

export class RequestDemoFormQueryDto {
  @ApiPropertyOptional({
    description: 'User email',
    example: 'test@gptpricing.com',
  })
  @IsOptional()
  @IsString()
  email?: string;

  @ApiProperty({
    description: 'Secret Key',
    example: 'a8c78a6sdasd8as9d8asd7',
  })
  @IsString({
    message: 'Secret must be a string',
  })
  secret: string;
}
