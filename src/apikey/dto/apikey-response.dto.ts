import { ApiProperty } from '@nestjs/swagger';

export class ApiKeyResponseDto {
  @ApiProperty({
    description: 'Api key name',
    example: 'Hyatus',
  })
  name: string;

  @ApiProperty({
    description: 'Account ID of the api',
    example: '123456',
  })
  accountId: number;

  @ApiProperty({
    description: 'API key',
    example: '123ASD4DSF56z',
  })
  apiKey: string;

  @ApiProperty({
    description: 'API key ID',
    example: 'SDF87SDF89DS7F89',
  })
  _id: string;

  @ApiProperty({
    description: 'API key status',
    example: 'active',
  })
  active: boolean;
}
