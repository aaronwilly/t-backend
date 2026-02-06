import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsNumber } from 'class-validator';

export class UpdateTagDto {
  @ApiProperty({ description: 'Current tag name to update' })
  @IsString()
  @IsNotEmpty()
  oldName: string;

  @ApiProperty({ description: 'New tag name' })
  @IsString()
  @IsNotEmpty()
  newName: string;
}

export class TagInfoDto {
  @ApiProperty({ description: 'Tag name' })
  @IsString()
  name: string;

  @ApiProperty({ description: 'Number of tasks using this tag' })
  @IsNumber()
  taskCount: number;
}

export class TagsListDto {
  @ApiProperty({
    description: 'List of tags with task counts',
    type: [TagInfoDto],
  })
  tags: TagInfoDto[];

  @ApiProperty({ description: 'Total number of unique tags' })
  total: number;
}

export class DeleteTagDto {
  @ApiProperty({ description: 'Tag name to delete' })
  @IsString()
  @IsNotEmpty()
  name: string;
}
