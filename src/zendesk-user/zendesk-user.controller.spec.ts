import { Test, TestingModule } from '@nestjs/testing';
import { ZendeskUserController } from './zendesk-user.controller';
import { ZendeskUserService } from './zendesk-user.service';

describe('ZendeskUserController', () => {
  let controller: ZendeskUserController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ZendeskUserController],
      providers: [ZendeskUserService],
    }).compile();

    controller = module.get<ZendeskUserController>(ZendeskUserController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
