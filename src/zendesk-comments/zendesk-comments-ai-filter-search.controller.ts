import { Controller, HttpStatus, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { ZendeskCommentsAISearchService } from './zendesk-comment-ai-filter-search.service';
import { AISearchDto } from './dto/ai-search.dto';

@Controller('zendesk-comments-ai-filter-search')
export class ZendeskCommentsAISearchController {
  constructor(
    private readonly zendeskCommentsAISearchService: ZendeskCommentsAISearchService,
  ) {}

  @ApiBearerAuth()
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'The comments have been successfully fetched and updated',
  })
  @Get('search')
  async aiSearch(@Query() query: AISearchDto) {
    return this.zendeskCommentsAISearchService.aiFilteredSearch(query);
  }
}
