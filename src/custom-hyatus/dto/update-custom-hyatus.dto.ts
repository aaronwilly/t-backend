import { PartialType } from '@nestjs/swagger';
import { CreateCustomHyatusDto } from './create-custom-hyatus.dto';

export class UpdateCustomHyatusDto extends PartialType(CreateCustomHyatusDto) {}
