import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConversationSummariesService } from './conversation-summaries.service';
import { ConversationSummariesController } from './conversation-summaries.controller';

@Module({
  imports: [
    MongooseModule.forFeature([], 'zendesk'),
    TypeOrmModule.forFeature([]),
  ],
  controllers: [ConversationSummariesController],
  providers: [ConversationSummariesService],
  exports: [ConversationSummariesService],
})
export class ConversationSummariesModule {}

