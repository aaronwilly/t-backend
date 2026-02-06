import { Test, TestingModule } from '@nestjs/testing';
import { ZendeskKeycafeService } from './zendesk-keycafe.service';

describe('ZendeskKeycafeService', () => {
  let service: ZendeskKeycafeService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [ZendeskKeycafeService],
    }).compile();

    service = module.get<ZendeskKeycafeService>(ZendeskKeycafeService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
