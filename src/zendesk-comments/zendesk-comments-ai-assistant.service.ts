import {
  Injectable,
  NotFoundException,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { CreateZendeskCommentAIAssistantDto } from './dto/update-zendesk-comment-ai-assistant.dto';
import {
  ZendeskCommentsAIAssistant,
  ZendeskCommentsAIAssistantDocument,
} from './schemas/zendesk-comments-ai-assistant.schema';
import { UsersService } from 'src/users/users.service';
import { tokenEmail } from 'src/decorators/tokenEmail.decorator';

@Injectable()
export class ZendeskCommentsAIAssistantService {
  constructor(
    @InjectModel(ZendeskCommentsAIAssistant.name, 'zendesk')
    private zendeskCommentsAIAssistant: Model<ZendeskCommentsAIAssistantDocument>,
    private readonly userService: UsersService,
  ) {}

  async updateConversation(
    aiAssistantMessage: CreateZendeskCommentAIAssistantDto,
    userData: tokenEmail,
  ) {
    try {
      let user = null;

      // Find user
      if (userData?.sub) {
        user = await this.userService.findUserByEmail({
          email: userData.sub,
        });
      }
      const updated = await this.zendeskCommentsAIAssistant.findOneAndUpdate(
        {
          thread_id: aiAssistantMessage.thread_id,
          ...(user ? { user: user?._id } : { user: null }),
        },
        {
          ...aiAssistantMessage,
        },
        {
          upsert: true,
          new: true,
        },
      );

      // If for some reason the update returns `null` (though `upsert: true` usually won't),
      // you might still handle that case:
      if (!updated) {
        throw new NotFoundException(
          `Failed to update or create conversation with thread_id: ${aiAssistantMessage.thread_id}`,
        );
      }

      return updated;
    } catch (error) {
      // Log the error (optional)
      console.error('Error updating conversation:', error);

      // Rethrow or wrap error using a NestJS exception
      throw new InternalServerErrorException('Could not update conversation');
    }
  }

  async getConevrsation(thread_id: string, userData: tokenEmail) {
    try {
      let user = null;

      // Find user
      if (userData?.sub) {
        user = await this.userService.findUserByEmail({
          email: userData.sub,
        });
      }
      const conversations = await this.zendeskCommentsAIAssistant.findOne({
        thread_id,
        ...(user ? { user: user?._id } : { user: null }),
      });
      if (!conversations) {
        throw new NotFoundException(
          `No conversation found for thread_id: ${thread_id}`,
        );
      }
      return conversations;
    } catch (error) {
      console.error('Error retrieving conversation:', error);
      throw new InternalServerErrorException('Could not retrieve conversation');
    }
  }

  async removeConevrsation(thread_id: string, userData: tokenEmail) {
    try {
      let user = null;

      // Find user
      if (userData?.sub) {
        user = await this.userService.findUserByEmail({
          email: userData.sub,
        });
      }
      const conversations =
        await this.zendeskCommentsAIAssistant.findOneAndDelete({
          thread_id,
          ...(user ? { user: user?._id } : { user: null }),
        });
      if (!conversations) {
        throw new NotFoundException(
          `No conversation found for thread_id: ${thread_id}`,
        );
      }
      return conversations;
    } catch (error) {
      console.error('Error retrieving conversation:', error);
      throw new InternalServerErrorException('Could not retrieve conversation');
    }
  }

  async getAllConversations(email: string) {
    try {
      // Find user
      const user = await this.userService.findUserByEmail({
        email,
      });

      if (!user) {
        throw new UnauthorizedException({
          message: 'User not found',
        });
      }

      // Find all conversations related to the user
      const conversations = await this.zendeskCommentsAIAssistant.find({
        user,
      });
      if (!conversations) {
        throw new NotFoundException(`No conversation found for user`);
      }
      return conversations;
    } catch (error) {
      console.error('Error retrieving conversation:', error);
      throw new InternalServerErrorException('Could not retrieve conversation');
    }
  }
}
