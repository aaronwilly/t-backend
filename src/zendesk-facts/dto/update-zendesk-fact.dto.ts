import { PartialType } from '@nestjs/swagger';
import { CreateZendeskFactDto } from './create-zendesk-fact.dto';

export class UpdateZendeskFactDto extends PartialType(CreateZendeskFactDto) {}
