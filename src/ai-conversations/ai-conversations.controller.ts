import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
} from '@nestjs/common';
import { AIConversationsService } from './ai-conversations.service';
import { CreateConversationDto, AddMessagesDto } from './dto';
import { JwtSimplifiedGuard } from 'src/reservation-history/auth/jwt-simplified.guard';

@Controller('ai-conversations')
@UseGuards(JwtSimplifiedGuard)
export class AIConversationsController {
  constructor(private readonly conversationsService: AIConversationsService) {}

  /**
   * Create a new conversation with the first message
   */
  @Post()
  async createConversation(@Request() req, @Body() dto: CreateConversationDto) {
    return this.conversationsService.createConversation(req.user.id, dto);
  }

  /**
   * Get all conversations for the current user
   */
  @Get()
  async getConversations(
    @Request() req,
    @Query('limit') limit?: string,
    @Query('skip') skip?: string,
    @Query('includeArchived') includeArchived?: string,
  ) {
    return this.conversationsService.getConversations(req.user.id, {
      limit: limit ? parseInt(limit, 10) : undefined,
      skip: skip ? parseInt(skip, 10) : undefined,
      includeArchived: includeArchived === 'true',
    });
  }

  /**
   * Get a single conversation by ID
   */
  @Get(':id')
  async getConversation(@Request() req, @Param('id') id: string) {
    return this.conversationsService.getConversation(id, req.user.id);
  }

  /**
   * Add messages to a conversation
   */
  @Post(':id/messages')
  async addMessages(
    @Request() req,
    @Param('id') id: string,
    @Body() dto: AddMessagesDto,
  ) {
    return this.conversationsService.addMessages(id, req.user.id, dto);
  }

  /**
   * Update conversation title
   */
  @Put(':id/title')
  async updateTitle(
    @Request() req,
    @Param('id') id: string,
    @Body('title') title: string,
  ) {
    return this.conversationsService.updateTitle(id, req.user.id, title);
  }

  /**
   * Archive a conversation
   */
  @Put(':id/archive')
  async archiveConversation(@Request() req, @Param('id') id: string) {
    return this.conversationsService.archiveConversation(id, req.user.id);
  }

  /**
   * Delete a conversation
   */
  @Delete(':id')
  async deleteConversation(@Request() req, @Param('id') id: string) {
    await this.conversationsService.deleteConversation(id, req.user.id);
    return { success: true };
  }

  /**
   * Delete all conversations for the current user
   */
  @Delete()
  async deleteAllConversations(@Request() req) {
    const result = await this.conversationsService.deleteAllConversations(
      req.user.id,
    );
    return { success: true, deletedCount: result.deletedCount };
  }
}
