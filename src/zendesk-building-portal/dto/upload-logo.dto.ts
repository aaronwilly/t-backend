import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsEmail } from 'class-validator';

export class UploadLogoDto {
  @ApiProperty({ description: 'Building name', example: 'Building A' })
  @IsString()
  @IsNotEmpty()
  building: string;

  @ApiProperty({ description: 'User email', example: 'user@example.com' })
  @IsEmail()
  @IsNotEmpty()
  email: string;
}

export class UpdateLogoDto {
  @ApiProperty({ description: 'Building name', example: 'Building A' })
  @IsString()
  @IsNotEmpty()
  building: string;

  @ApiProperty({ description: 'User email', example: 'user@example.com' })
  @IsEmail()
  @IsNotEmpty()
  email: string;
}

export class GetLogoDto {
  @ApiProperty({ description: 'Building name', example: 'Building A' })
  @IsString()
  @IsNotEmpty()
  building: string;

  @ApiProperty({ description: 'User email', example: 'user@example.com' })
  @IsEmail()
  @IsNotEmpty()
  email: string;
}

export class LogoResponseDto {
  @ApiProperty({ description: 'Logo URL' })
  url: string;

  @ApiProperty({ description: 'Building name' })
  building: string;

  @ApiProperty({ description: 'User email' })
  email: string;

  @ApiProperty({ description: 'Success message' })
  message: string;
}
