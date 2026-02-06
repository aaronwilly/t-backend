import { Test, TestingModule } from '@nestjs/testing';
import { ZendeskCommentsService } from './zendesk-comments.service';

describe('ZendeskCommentsService', () => {
  let service: ZendeskCommentsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [ZendeskCommentsService],
    }).compile();

    service = module.get<ZendeskCommentsService>(ZendeskCommentsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
