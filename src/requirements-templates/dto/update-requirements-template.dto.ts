import { PartialType } from '@nestjs/swagger';
import { CreateRequirementsTemplateDto } from './create-requirements-template.dto';

export class UpdateRequirementsTemplateDto extends PartialType(
  CreateRequirementsTemplateDto,
) {}
