import { ApiProperty } from '@nestjs/swagger';

export class BulkDeleteDto {
  @ApiProperty({
    type: [String],
    description: 'List of mapping IDs to delete',
  })
  ids: string[];
}
