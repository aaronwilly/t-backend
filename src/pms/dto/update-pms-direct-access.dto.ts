import { IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { ApiKeyNames } from 'src/apikey/schemas/apikey.schema';

export class UpdatePmsDirectAccessDto {
  @ApiProperty({
    description: 'MongoDB document ID (required for updates)',
    example: '507f191e810c19729de860ea',
  })
  @IsString()
  _id: string;

  @ApiProperty({
    description: 'PMS provider name',
    example: ApiKeyNames.Hostaway,
  })
  name: ApiKeyNames;

  @ApiProperty({
    description: 'Email/Account ID/API Key (PMS specific)',
    example: 'test@gptpricing.com',
  })
  @IsString()
  email: string;

  @ApiProperty({
    description: 'Password/API Secret (PMS specific)',
    example: 'password123',
  })
  @IsString()
  password: string;
}
