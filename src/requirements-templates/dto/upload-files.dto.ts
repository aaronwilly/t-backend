import { IsNumber, IsNotEmpty } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class UploadFilesDto {
  @ApiProperty({ description: 'Task ID the files belong to' })
  @IsNotEmpty()
  task_id: number;

  @ApiProperty({ description: 'Requirement item ID the files are for' })
  @IsNotEmpty()
  requirement_item_id: number;
}
