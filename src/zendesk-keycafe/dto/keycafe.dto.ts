import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class AssignKeyDto {
  @ApiProperty({ example: 123, description: 'Key ID to assign' })
  @IsString()
  keyId: string;
}
export class RemoveKeyDto {
  @ApiProperty({ example: 123, description: 'Key ID to remove' })
  @IsString()
  keyId: string;
}
