import { Test, TestingModule } from '@nestjs/testing';
import { ZendeskCitiesController } from './zendesk-cities.controller';
import { ZendeskCitiesService } from './zendesk-cities.service';

describe('ZendeskCitiesController', () => {
  let controller: ZendeskCitiesController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ZendeskCitiesController],
      providers: [ZendeskCitiesService],
    }).compile();

    controller = module.get<ZendeskCitiesController>(ZendeskCitiesController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
