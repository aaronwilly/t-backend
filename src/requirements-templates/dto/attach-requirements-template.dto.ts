import { IsNumber, IsNotEmpty } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class AttachRequirementsTemplateDto {
  @ApiProperty({
    description: 'Requirements template ID to attach to the task',
  })
  @IsNumber()
  @IsNotEmpty()
  requirements_template_id: number;
}
