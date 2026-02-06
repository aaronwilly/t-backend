import { Test, TestingModule } from '@nestjs/testing';
import { GuestClaimsController } from './guest-claims.controller';

describe('GuestClaimsController', () => {
  let controller: GuestClaimsController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [GuestClaimsController],
    }).compile();

    controller = module.get<GuestClaimsController>(GuestClaimsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
