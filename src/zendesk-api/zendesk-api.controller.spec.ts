import { Test, TestingModule } from '@nestjs/testing';
import { ZendeskApiController } from './zendesk-api.controller';
import { ZendeskApiService } from './zendesk-api.service';

describe('ZendeskApiController', () => {
  let controller: ZendeskApiController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ZendeskApiController],
      providers: [ZendeskApiService],
    }).compile();

    controller = module.get<ZendeskApiController>(ZendeskApiController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
