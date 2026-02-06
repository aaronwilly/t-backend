import { Test, TestingModule } from '@nestjs/testing';
import { CustomHyatusController } from './custom-hyatus.controller';
import { CustomHyatusService } from './custom-hyatus.service';

describe('CustomHyatusController', () => {
  let controller: CustomHyatusController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CustomHyatusController],
      providers: [CustomHyatusService],
    }).compile();

    controller = module.get<CustomHyatusController>(CustomHyatusController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
