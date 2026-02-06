import {
  Controller,
  Post,
  Body,
  ForbiddenException,
  HttpStatus,
  Get,
  Query,
  Response,
  BadRequestException,
  Param,
} from '@nestjs/common';
import { ZendeskCommentsUpdateService } from './zendesk-comments-update.service';
import {
  CreateZendeskCommentDto,
  ReclassifyNewReservationDto,
} from './dto/create-zendesk-comment.dto';
import { keys } from 'src/configs/keys';
import { ApiResponse } from '@nestjs/swagger';
import { ZendeskCommentResponseWithUsersDto } from './dto/add-zendesk-comment-response.dto';
import {
  FindCommentsAttributesQueryDto,
  FindCommentsQueryDto,
  FindCommentsSummaryQueryDto,
  GetUserIdFromReservationId,
  GetUserAiSummaryQueryDto,
} from './dto/find-comments.dto';
import {
  GetNextResponseQueryDto,
  GetNextResponseResponseDto,
} from './dto/get-next-response.dto';
import { ZendeskCommentsAiService } from './zendesk-comments-ai.service';
import { ZendeskCommentDto } from './dto/add-zendesk-comment.dto';
import { ZendeskCommentsAiSummaryService } from './zendesk-comments-ai-summary.service';
import { ZendeskCommentsAIChatResponseService } from './zendesk-comments-ai-chat-response.service';
import { AIResponseQueryDto } from './dto/ai-chat-response.dto';
import {
  ConversationHistoryQueryDto,
  ConversationHistoryResponseDto,
} from './dto/conversation-history.dto';

@Controller('zendesk-comments')
export class ZendeskCommentsController {
  constructor(
    private readonly zendeskCommentsUpdateService: ZendeskCommentsUpdateService,
    private readonly zendeskCommentsAiService: ZendeskCommentsAiService,
    private readonly zendeskCommentsAiSummaryService: ZendeskCommentsAiSummaryService,
    private readonly zendeskCommentsAIChatResponseService: ZendeskCommentsAIChatResponseService,
  ) {}

  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'The comments have been successfully fetched and updated',
    type: ZendeskCommentResponseWithUsersDto,
  })
  @Post()
  create(
    @Body() zendeskCommentDto: CreateZendeskCommentDto,
  ): ReturnType<ZendeskCommentsUpdateService['updateComments']> {
    // If secret does not match, return 403 Forbidden
    if (zendeskCommentDto.secret !== keys.zendeskCommentSecret) {
      throw new ForbiddenException(
        "You don't have permission to access this resource",
      );
    }
    return this.zendeskCommentsUpdateService.updateComments(
      Number(zendeskCommentDto.ticket_id),
    );
  }

  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'Reclassify new reservation using email or phone and ticket ID',
  })
  @Post('reclassify-new-reservation')
  reclassifyNewReservation(
    @Body() reclassifyNewReservationDto: ReclassifyNewReservationDto,
  ) {
    // If secret does not match, return 403 Forbidden
    if (reclassifyNewReservationDto.secret !== keys.zendeskCommentSecret) {
      throw new ForbiddenException(
        "You don't have permission to access this resource",
      );
    }
    return this.zendeskCommentsUpdateService.reclassifyNewReservation(
      reclassifyNewReservationDto.email,
      reclassifyNewReservationDto.phone,
    );
  }

  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Get all comments sorted by time',
    type: ZendeskCommentDto,
    isArray: true,
  })
  @Get()
  getAllComments(@Query() findCommentsQueryDto: FindCommentsQueryDto) {
    // If secret does not match, return 403 Forbidden
    if (findCommentsQueryDto.secret !== keys.zendeskCommentSecret) {
      throw new ForbiddenException(
        "You don't have permission to access this resource",
      );
    }
    return this.zendeskCommentsUpdateService.findComments(findCommentsQueryDto);
  }

  @ApiResponse({
    status: HttpStatus.OK,
    description: 'The comments have been successfully fetched',
  })
  @Get('ai-summary')
  async aiSummary(@Query() query: FindCommentsSummaryQueryDto) {
    if (query.secret !== keys.zendeskCommentSecret) {
      throw new ForbiddenException(
        "You don't have permission to access this resource",
      );
    }

    // If `customUserField` is present, attempt to parse it
    let parsedCustomUserField = null;
    if (query.customUserField) {
      try {
        parsedCustomUserField = JSON.parse(query.customUserField);
      } catch (err) {
        throw new ForbiddenException(
          'Invalid JSON passed in "customUserField". Please check your request.',
        );
      }
    }

    return this.zendeskCommentsAiSummaryService.aiSummary(
      query,
      parsedCustomUserField,
    );
  }
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'AI summary for all user tickets has been successfully generated',
  })
  @Get('user-ai-summary')
  async getUserAiSummary(@Query() query: GetUserAiSummaryQueryDto) {
    if (!query.user_id) {
      throw new BadRequestException('user_id is required');
    }

    return this.zendeskCommentsUpdateService.getUserAiSummary(query.user_id);
  }

  @ApiResponse({
    status: HttpStatus.OK,
    description: 'The comments have been successfully fetched',
  })
  @Get('ai-attributes')
  aiAttributes(
    @Query() query: FindCommentsAttributesQueryDto,
  ): ReturnType<ZendeskCommentsAiService['aiAttributes']> {
    // If secret does not match, return 403 Forbidden
    if (query.secret !== keys.zendeskCommentSecret) {
      throw new ForbiddenException(
        "You don't have permission to access this resource",
      );
    }

    return this.zendeskCommentsAiService.aiAttributes(query);
  }

  @ApiResponse({
    status: HttpStatus.OK,
    description: 'The comments have been successfully fetched',
  })
  @Post('ai-chat')
  async aiChat(
    @Body()
    body: {
      messages: [];
    },
    @Response() res,
  ) {
    // If secret does not match, return 403 Forbidden
    // if (query.secret !== keys.zendeskCommentSecret) {
    //   throw new ForbiddenException(
    //     "You don't have permission to access this resource",
    //   );
    // }

    return this.zendeskCommentsAiService.aiChatbot(body, res);
  }

  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Get user id from reservation id',
  })
  @Get('userid-to-reservationid')
  async getUserIdFromReservationId(@Query() query: GetUserIdFromReservationId) {
    return this.zendeskCommentsUpdateService.getUserIdFromReservationId(
      query.reservation_id,
    );
  }

  @ApiResponse({
    status: HttpStatus.OK,
    description: 'AI chat response',
  })
  @Get('ai-chat-response')
  async aiChatResponse(@Query() query: AIResponseQueryDto) {
    if (query.secret !== keys.zendeskCommentSecret) {
      throw new ForbiddenException(
        "You don't have permission to access this resource",
      );
    }

    return this.zendeskCommentsAIChatResponseService.aiChatResponse(query);
  }

  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Get conversation history with tickets and comments',
    type: ConversationHistoryResponseDto,
  })
  @Get('conversation-history')
  async getConversationHistory(
    @Query() query: ConversationHistoryQueryDto,
  ): Promise<ConversationHistoryResponseDto> {
    return this.zendeskCommentsUpdateService.getConversationHistory(query);
  }

  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Get next response for a ticket, generate if not found',
    type: GetNextResponseResponseDto,
  })
  @Get('next-response/:ticketId')
  async getNextResponse(
    @Param('ticketId') ticketId: string,
    @Query() query: GetNextResponseQueryDto,
  ): Promise<GetNextResponseResponseDto> {
    const ticketIdNumber = parseInt(ticketId, 10);

    if (isNaN(ticketIdNumber)) {
      throw new BadRequestException('Invalid ticket ID');
    }

    return this.zendeskCommentsUpdateService.getNextResponse(ticketIdNumber, {
      reservationId: query.reservation_id,
      internalName: query.internal_name,
      searchFacts: query.search_facts,
      forceRegenerate: query.force_regenerate,
    });
  }

  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Identify conversation reservation for a ticket',
  })
  @Get('identify-conversation-reservation/:ticketId')
  async identifyConversationReservation(
    @Param('ticketId') ticketId: string,
  ): Promise<any> {
    const ticketIdNumber = parseInt(ticketId, 10);

    if (isNaN(ticketIdNumber)) {
      throw new BadRequestException('Invalid ticket ID');
    }

    return this.zendeskCommentsUpdateService.identifyConversationReservation(
      ticketIdNumber,
    );
  }
}
