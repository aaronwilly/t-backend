import { Test, TestingModule } from '@nestjs/testing';
import { ZendeskKeycafeController } from './zendesk-keycafe.controller';

describe('ZendeskKeycafeController', () => {
  let controller: ZendeskKeycafeController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ZendeskKeycafeController],
    }).compile();

    controller = module.get<ZendeskKeycafeController>(ZendeskKeycafeController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
