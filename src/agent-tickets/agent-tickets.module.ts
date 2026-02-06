import { Module } from '@nestjs/common';
import { AgentTicketsService } from './agent-tickets.service';
import { AgentTicketsController } from './agent-tickets.controller';
import { MongooseModule } from '@nestjs/mongoose';
import {
  ZendeskTicket,
  ZendeskTicketSchema,
} from 'src/zendesk-comments/schemas/zendesk-tickets.schema';
import {
  ZendeskComment,
  ZendeskCommentSchema,
} from 'src/zendesk-comments/schemas/zendesk-comments.schema';
import {
  ZendeskUser,
  ZendeskUserSchema,
} from 'src/zendesk-user/schemas/zendesk-users.schema';

@Module({
  imports: [
    MongooseModule.forFeature(
      [
        { name: ZendeskTicket.name, schema: ZendeskTicketSchema },
        { name: ZendeskComment.name, schema: ZendeskCommentSchema },
        { name: ZendeskUser.name, schema: ZendeskUserSchema },
      ],
      'zendesk',
    ),
  ],
  controllers: [AgentTicketsController],
  providers: [AgentTicketsService],
})
export class AgentTicketsModule {}
