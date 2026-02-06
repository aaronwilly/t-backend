import { Test, TestingModule } from '@nestjs/testing';
import { ZendeskContactsService } from './zendesk-contacts.service';

describe('ZendeskContactsService', () => {
  let service: ZendeskContactsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [ZendeskContactsService],
    }).compile();

    service = module.get<ZendeskContactsService>(ZendeskContactsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
