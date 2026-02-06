import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  AIConversation,
  AIConversationDocument,
} from './schemas/ai-conversation.schema';
import { CreateConversationDto, AddMessagesDto } from './dto';

@Injectable()
export class AIConversationsService {
  constructor(
    @InjectModel(AIConversation.name, 'listings')
    private conversationModel: Model<AIConversationDocument>,
  ) {}

  /**
   * Create a new conversation with the first message
   */
  async createConversation(
    userId: string,
    dto: CreateConversationDto,
  ): Promise<AIConversationDocument> {
    // Generate title from first message content or use default
    const title =
      dto.title ||
      this.generateTitle(dto.message.content || dto.message.parts?.[0]?.text);

    const conversation = new this.conversationModel({
      user_id: userId,
      title,
      messages: [
        {
          ...dto.message,
          createdAt: new Date(),
        },
      ],
      last_message_at: new Date(),
    });

    return conversation.save();
  }

  /**
   * Add messages to an existing conversation
   */
  async addMessages(
    conversationId: string,
    userId: string,
    dto: AddMessagesDto,
  ): Promise<AIConversationDocument> {
    const conversation = await this.conversationModel.findOne({
      _id: conversationId,
      user_id: userId,
    });

    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }

    const messagesWithTimestamp = dto.messages.map((msg) => ({
      ...msg,
      createdAt: new Date(),
    }));

    conversation.messages.push(...messagesWithTimestamp);
    conversation.last_message_at = new Date();

    return conversation.save();
  }

  /**
   * Get all conversations for a user
   */
  async getConversations(
    userId: string,
    options: { limit?: number; skip?: number; includeArchived?: boolean } = {},
  ): Promise<AIConversationDocument[]> {
    const { limit = 50, skip = 0, includeArchived = false } = options;

    const query: any = { user_id: userId };
    if (!includeArchived) {
      query.is_archived = { $ne: true };
    }

    return this.conversationModel
      .find(query)
      .sort({ last_message_at: -1 })
      .skip(skip)
      .limit(limit)
      .exec();
  }

  /**
   * Get a single conversation by ID
   */
  async getConversation(
    conversationId: string,
    userId: string,
  ): Promise<AIConversationDocument> {
    const conversation = await this.conversationModel.findOne({
      _id: conversationId,
      user_id: userId,
    });

    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }

    return conversation;
  }

  /**
   * Update conversation title
   */
  async updateTitle(
    conversationId: string,
    userId: string,
    title: string,
  ): Promise<AIConversationDocument> {
    const conversation = await this.conversationModel.findOneAndUpdate(
      { _id: conversationId, user_id: userId },
      { title },
      { new: true },
    );

    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }

    return conversation;
  }

  /**
   * Archive a conversation
   */
  async archiveConversation(
    conversationId: string,
    userId: string,
  ): Promise<AIConversationDocument> {
    const conversation = await this.conversationModel.findOneAndUpdate(
      { _id: conversationId, user_id: userId },
      { is_archived: true },
      { new: true },
    );

    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }

    return conversation;
  }

  /**
   * Delete a conversation
   */
  async deleteConversation(
    conversationId: string,
    userId: string,
  ): Promise<void> {
    const result = await this.conversationModel.deleteOne({
      _id: conversationId,
      user_id: userId,
    });

    if (result.deletedCount === 0) {
      throw new NotFoundException('Conversation not found');
    }
  }

  /**
   * Delete all conversations for a user
   */
  async deleteAllConversations(
    userId: string,
  ): Promise<{ deletedCount: number }> {
    const result = await this.conversationModel.deleteMany({
      user_id: userId,
    });

    return { deletedCount: result.deletedCount };
  }

  /**
   * Generate a title from the first message
   */
  private generateTitle(content?: string): string {
    if (!content) return 'New Conversation';

    // Truncate to first 50 characters
    const truncated = content.substring(0, 50);
    return truncated.length < content.length ? `${truncated}...` : truncated;
  }
}
