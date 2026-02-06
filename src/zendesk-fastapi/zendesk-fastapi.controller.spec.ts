import { Test, TestingModule } from '@nestjs/testing';
import { ZendeskFastapiController } from './zendesk-fastapi.controller';
import { ZendeskFastapiService } from './zendesk-fastapi.service';

describe('ZendeskFastapiController', () => {
  let controller: ZendeskFastapiController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ZendeskFastapiController],
      providers: [ZendeskFastapiService],
    }).compile();

    controller = module.get<ZendeskFastapiController>(ZendeskFastapiController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
