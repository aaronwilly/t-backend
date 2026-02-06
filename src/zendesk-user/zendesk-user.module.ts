import { Module, forwardRef } from '@nestjs/common';
import { ZendeskUserService } from './zendesk-user.service';
import { ZendeskUserController } from './zendesk-user.controller';
import { MongooseModule } from '@nestjs/mongoose';
import { ZendeskUser, ZendeskUserSchema } from './schemas/zendesk-users.schema';
import {
  Contact,
  ContactSchema,
} from '../zendesk-contacts/schemas/contact.schema';
import { Log, LogSchema } from '../pms/schemas/logs.schema';
import { ZendeskApiService } from 'src/zendesk-api/zendesk-api.service';
import { HttpModule } from '@nestjs/axios';
import { ZendeskApiModule } from 'src/zendesk-api/zendesk-api.module';
import {
  ZendeskComment,
  ZendeskCommentSchema,
} from '../zendesk-comments/schemas/zendesk-comments.schema';
import {
  ZendeskTicket,
  ZendeskTicketSchema,
} from '../zendesk-comments/schemas/zendesk-tickets.schema';
import { ZendeskCommentsModule } from '../zendesk-comments/zendesk-comments.module';

@Module({
  imports: [
    ZendeskApiModule,
    forwardRef(() => ZendeskCommentsModule),
    HttpModule.register({
      timeout: 5000,
      maxRedirects: 5,
    }),
    MongooseModule.forFeature(
      [
        { name: ZendeskUser.name, schema: ZendeskUserSchema },
        { name: Contact.name, schema: ContactSchema },
        { name: ZendeskComment.name, schema: ZendeskCommentSchema },
        { name: ZendeskTicket.name, schema: ZendeskTicketSchema },
      ],
      'zendesk',
    ),
    MongooseModule.forFeature(
      [{ name: Log.name, schema: LogSchema }],
      'listings',
    ),
  ],
  controllers: [ZendeskUserController],
  providers: [ZendeskUserService, ZendeskApiService],
})
export class ZendeskUserModule {}
