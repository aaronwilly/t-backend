import { Test, TestingModule } from '@nestjs/testing';
import { ZendeskCitiesService } from './zendesk-cities.service';

describe('ZendeskCitiesService', () => {
  let service: ZendeskCitiesService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [ZendeskCitiesService],
    }).compile();

    service = module.get<ZendeskCitiesService>(ZendeskCitiesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
