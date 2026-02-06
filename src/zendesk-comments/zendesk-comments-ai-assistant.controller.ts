import {
  Controller,
  Post,
  Body,
  HttpStatus,
  Get,
  UseGuards,
  Request,
  Param,
  Delete,
} from '@nestjs/common';
import { ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { ZendeskCommentsAIAssistantService } from './zendesk-comments-ai-assistant.service';
import { CreateZendeskCommentAIAssistantDto } from './dto/update-zendesk-comment-ai-assistant.dto';
import {
  tokenEmail as JwtTokenEmail,
  TokenEmail,
} from 'src/decorators/tokenEmail.decorator';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';

@Controller('zendesk-comments-ai-assistant')
export class ZendeskCommentsAIAssistantController {
  constructor(
    private readonly zendeskCommentsAIAssistantService: ZendeskCommentsAIAssistantService,
  ) {}

  @ApiBearerAuth()
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'The comments have been successfully fetched and updated',
  })
  @Post('conversation')
  async updateAIAssistantMessages(
    @TokenEmail()
    userData: JwtTokenEmail,
    @Body()
    body: CreateZendeskCommentAIAssistantDto,
  ) {
    return this.zendeskCommentsAIAssistantService.updateConversation(
      body,
      userData,
    );
  }

  @ApiBearerAuth()
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Get all previous messages related to a thread_id',
    type: CreateZendeskCommentAIAssistantDto,
  })
  @Get(':id')
  async fetchAllMessages(
    @TokenEmail()
    userData: JwtTokenEmail,
    @Param('id') id: string,
  ) {
    return this.zendeskCommentsAIAssistantService.getConevrsation(id, userData);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Get all previous messages',
    type: CreateZendeskCommentAIAssistantDto,
    isArray: true,
  })
  @Get()
  async getAllConversations(@Request() req) {
    return this.zendeskCommentsAIAssistantService.getAllConversations(
      req.user.email,
    );
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiResponse({
    status: HttpStatus.NO_CONTENT,
    description: 'API key deleted',
  })
  @Delete(':id')
  remove(
    @TokenEmail()
    userData: JwtTokenEmail,
    @Param('id') id: string,
  ) {
    return this.zendeskCommentsAIAssistantService.removeConevrsation(
      id,
      userData,
    );
  }
}
