import { Test, TestingModule } from '@nestjs/testing';
import { ZendeskContactsController } from './zendesk-contacts.controller';
import { ZendeskContactsService } from './zendesk-contacts.service';

describe('ZendeskContactsController', () => {
  let controller: ZendeskContactsController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ZendeskContactsController],
      providers: [ZendeskContactsService],
    }).compile();

    controller = module.get<ZendeskContactsController>(
      ZendeskContactsController,
    );
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
