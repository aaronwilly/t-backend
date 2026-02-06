import { Module } from '@nestjs/common';
import { ZendeskTicketsService } from './zendesk-tickets.service';
import { ZendeskTicketsController } from './zendesk-tickets.controller';
import { ZendeskApiModule } from 'src/zendesk-api/zendesk-api.module';
import { MongooseModule } from '@nestjs/mongoose';
import { HttpModule } from '@nestjs/axios';
import {
  ZendeskTicket,
  ZendeskTicketSchema,
} from 'src/zendesk-comments/schemas/zendesk-tickets.schema';

@Module({
  imports: [
    ZendeskApiModule,
    HttpModule.register({
      timeout: 5000,
      maxRedirects: 5,
    }),
    MongooseModule.forFeature(
      [{ name: ZendeskTicket.name, schema: ZendeskTicketSchema }],
      'zendesk',
    ),
  ],
  controllers: [ZendeskTicketsController],
  providers: [ZendeskTicketsService],
})
export class ZendeskTicketsModule {}
