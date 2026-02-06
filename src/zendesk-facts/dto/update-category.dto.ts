import { PartialType } from '@nestjs/swagger';
import { CreateFactCategoryDto } from './create-category.dto';

export class UpdateFactCategoryDto extends PartialType(CreateFactCategoryDto) {}
