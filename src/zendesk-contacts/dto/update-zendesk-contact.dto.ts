import { PartialType } from '@nestjs/swagger';
import { CreateZendeskContactDto } from './create-zendesk-contact.dto';

export class UpdateZendeskContactDto extends PartialType(
  CreateZendeskContactDto,
) {}
