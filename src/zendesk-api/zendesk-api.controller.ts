import { Controller } from '@nestjs/common';
import { ZendeskApiService } from './zendesk-api.service';

@Controller('zendesk-api')
export class ZendeskApiController {
  constructor(private readonly zendeskApiService: ZendeskApiService) {}
}
