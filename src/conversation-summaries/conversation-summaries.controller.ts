import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import {
  ConversationSummariesService,
  ConversationSummariesKpisResult,
} from './conversation-summaries.service';
import { ConversationSummariesKpisQueryDto } from './dto/conversation-summaries-kpis.dto';

@ApiTags('conversation-summaries')
@Controller('conversation-summaries')
export class ConversationSummariesController {
  constructor(private readonly conversationSummariesService: ConversationSummariesService) {}

  @Get('kpis')
  @ApiOperation({
    summary: 'Get KPIs for conversation summaries by building',
    description:
      'For a given building and date range (default last 30 days), returns: total reservations, count of building maintenance issues, cleanliness issues, and reservations with sentiment < 3.',
  })
  async getKpis(
    @Query() query: ConversationSummariesKpisQueryDto,
  ): Promise<ConversationSummariesKpisResult> {
    return this.conversationSummariesService.getBuildingKpis(query);
  }
}

