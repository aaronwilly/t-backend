import { Test, TestingModule } from '@nestjs/testing';
import { CustomHyatusService } from './custom-hyatus.service';

describe('CustomHyatusService', () => {
  let service: CustomHyatusService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [CustomHyatusService],
    }).compile();

    service = module.get<CustomHyatusService>(CustomHyatusService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
