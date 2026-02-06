import { PartialType } from '@nestjs/swagger';
import { CreateZendeskFastapiDto } from './create-zendesk-fastapi.dto';

export class UpdateZendeskFastapiDto extends PartialType(
  CreateZendeskFastapiDto,
) {}
