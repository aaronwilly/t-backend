import { PartialType } from '@nestjs/swagger';
import { CreatePmDto } from './create-pms.dto';

export class UpdatePmDto extends PartialType(CreatePmDto) {}
