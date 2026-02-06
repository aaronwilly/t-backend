import { Module } from '@nestjs/common';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';
import { ZendeskListingModule } from '../zendesk-listing/zendesk-listing.module';
import { ZendeskItemsModule } from '../zendesk-items/zendesk-items.module';
import { ZendeskFactsModule } from '../zendesk-facts/zendesk-facts.module';
import { TasksModule } from '../tasks/tasks.module';
import { ZendeskReservationModule } from '../zendesk-reservation/zendesk-reservation.module';
import { MenuModule } from '../menu/menu.module';

@Module({
  imports: [
    ZendeskListingModule,
    ZendeskItemsModule,
    ZendeskFactsModule,
    TasksModule,
    ZendeskReservationModule,
    MenuModule,
  ],
  controllers: [SearchController],
  providers: [SearchService],
  exports: [SearchService],
})
export class SearchModule {}
