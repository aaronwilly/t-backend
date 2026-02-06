import { ApiProperty } from '@nestjs/swagger';

export class CreateKeyMappingDto {
  @ApiProperty()
  internal_name: string;

  @ApiProperty()
  keycafe_key: string;

  @ApiProperty()
  key_id: number;
}

export class UpdateKeyMappingDto {
  @ApiProperty()
  internal_name: string;

  @ApiProperty()
  keycafe_key: string;

  @ApiProperty()
  key_id: number;
}
