import { Test, TestingModule } from '@nestjs/testing';
import { GuestClaimsService } from './guest-claims.service';

describe('GuestClaimsService', () => {
  let service: GuestClaimsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [GuestClaimsService],
    }).compile();

    service = module.get<GuestClaimsService>(GuestClaimsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
