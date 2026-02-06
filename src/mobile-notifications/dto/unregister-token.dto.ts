import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class UnregisterTokenDto {
  @ApiProperty({
    description: 'FCM/Expo Push Token to unregister',
    example: 'ExponentPushToken[xxxxxxxxxxxxxx]',
  })
  @IsString()
  token: string;
}
