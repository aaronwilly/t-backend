import { Test, TestingModule } from '@nestjs/testing';
import { ZendeskUserService } from './zendesk-user.service';

describe('ZendeskUserService', () => {
  let service: ZendeskUserService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [ZendeskUserService],
    }).compile();

    service = module.get<ZendeskUserService>(ZendeskUserService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
