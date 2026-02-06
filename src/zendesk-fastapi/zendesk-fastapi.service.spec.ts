import { Test, TestingModule } from '@nestjs/testing';
import { ZendeskFastapiService } from './zendesk-fastapi.service';

describe('ZendeskFastapiService', () => {
  let service: ZendeskFastapiService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [ZendeskFastapiService],
    }).compile();

    service = module.get<ZendeskFastapiService>(ZendeskFastapiService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
