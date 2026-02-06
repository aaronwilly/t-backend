import { PartialType } from '@nestjs/swagger';
import { CreateZendeskCityDto } from './create-zendesk-city.dto';

export class UpdateZendeskCityDto extends PartialType(CreateZendeskCityDto) {}
