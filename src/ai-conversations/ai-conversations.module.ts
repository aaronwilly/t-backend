import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AIConversationsController } from './ai-conversations.controller';
import { AIConversationsService } from './ai-conversations.service';
import {
  AIConversation,
  AIConversationSchema,
} from './schemas/ai-conversation.schema';
import { UsersModule } from 'src/users/users.module';
import { AuthModule } from 'src/auth/auth.module';

@Module({
  imports: [
    MongooseModule.forFeature(
      [{ name: AIConversation.name, schema: AIConversationSchema }],
      'listings',
    ),
    UsersModule,
    AuthModule,
  ],
  controllers: [AIConversationsController],
  providers: [AIConversationsService],
  exports: [AIConversationsService],
})
export class AIConversationsModule {}
