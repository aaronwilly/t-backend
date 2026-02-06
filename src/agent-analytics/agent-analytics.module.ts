import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  ZendeskTicket,
  ZendeskTicketSchema,
} from 'src/zendesk-comments/schemas/zendesk-tickets.schema';
import { AgentAnalyticsService } from './agent-analytics.service';
import { AgentAnalyticsController } from './agent-analytics.controller';
import { ZendeskReservationModule } from 'src/zendesk-reservation/zendesk-reservation.module';

@Module({
  imports: [
    MongooseModule.forFeature(
      [{ name: ZendeskTicket.name, schema: ZendeskTicketSchema }],
      'zendesk',
    ),
    ZendeskReservationModule,
  ],
  controllers: [AgentAnalyticsController],
  providers: [AgentAnalyticsService],
})
export class AgentAnalyticsModule {}
