import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HttpModule } from '@nestjs/axios';
// import { ThrottlerModule } from '@nestjs/throttler'; // TODO: Add throttler package

import { CommentsController } from './comments.controller';
import { CommentsService } from './comments.service';
import { Comment } from './entities/comment.entity';
import { CommentAttachment } from './entities/comment-attachment.entity';
import { CommentAiSummary } from './entities/comment-ai-summary.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([Comment, CommentAttachment, CommentAiSummary]),
    HttpModule.register({
      timeout: 30000,
      maxRedirects: 3,
    }),
    // ThrottlerModule.forRoot({
    //   ttl: 60,
    //   limit: 10,
    // }), // TODO: Add throttler configuration
  ],
  controllers: [CommentsController],
  providers: [CommentsService],
  exports: [CommentsService],
})
export class CommentsModule {}
