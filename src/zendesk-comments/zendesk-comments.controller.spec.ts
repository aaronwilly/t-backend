import { Test, TestingModule } from '@nestjs/testing';
import { ZendeskCommentsController } from './zendesk-comments.controller';
import { ZendeskCommentsService } from './zendesk-comments.service';

describe('ZendeskCommentsController', () => {
  let controller: ZendeskCommentsController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ZendeskCommentsController],
      providers: [ZendeskCommentsService],
    }).compile();

    controller = module.get<ZendeskCommentsController>(
      ZendeskCommentsController,
    );
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
