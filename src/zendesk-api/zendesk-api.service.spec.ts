import { Test, TestingModule } from '@nestjs/testing';
import { ZendeskApiService } from './zendesk-api.service';

describe('ZendeskApiService', () => {
  let service: ZendeskApiService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [ZendeskApiService],
    }).compile();

    service = module.get<ZendeskApiService>(ZendeskApiService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
