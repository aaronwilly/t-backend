import { PartialType } from '@nestjs/swagger';
import { CreateZendeskApiDto } from './create-zendesk-api.dto';

export class UpdateZendeskApiDto extends PartialType(CreateZendeskApiDto) {}
