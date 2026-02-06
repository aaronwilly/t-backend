import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SearchService, UniversalSearchResponse } from './search.service';

@ApiTags('search')
@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get('universal')
  @ApiOperation({ summary: 'Universal search across all content types' })
  @ApiQuery({ name: 'q', description: 'Search query', required: true })
  @ApiQuery({
    name: 'limit',
    description: 'Maximum results to return',
    required: false,
  })
  @ApiQuery({
    name: 'includeFacts',
    description: 'Include facts with vector search (slower)',
    required: false,
  })
  @ApiQuery({
    name: 'includeTasks',
    description: 'Include tasks with vector search (slower)',
    required: false,
  })
  @ApiQuery({
    name: 'lazy_load_facts',
    description: 'If true, skip facts search for faster initial load',
    required: false,
  })
  @ApiQuery({
    name: 'lazy_load_tasks',
    description: 'If true, skip tasks search for faster initial load',
    required: false,
  })
  @ApiQuery({
    name: 'reservationStatus',
    description:
      'Filter reservations by status (active, cancelled, inquiry, etc.)',
    required: false,
  })
  @ApiResponse({
    status: 200,
    description: 'Search results',
    type: Object,
  })
  async universalSearch(
    @Query('q') query: string,
    @Query('limit') limit?: string,
    @Query('includeFacts') includeFacts?: string,
    @Query('includeTasks') includeTasks?: string,
    @Query('lazy_load_facts') lazyLoadFacts?: string,
    @Query('lazy_load_tasks') lazyLoadTasks?: string,
    @Query('reservationStatus') status?: string,
  ): Promise<UniversalSearchResponse> {
    const limitNum = limit ? parseInt(limit, 10) : 50;
    const includeFactsBool = includeFacts === 'true' || includeFacts === '1';
    const includeTasksBool = includeTasks === 'true' || includeTasks === '1';
    const lazyLoadFactsBool = lazyLoadFacts === 'true' || lazyLoadFacts === '1';
    const lazyLoadTasksBool = lazyLoadTasks === 'true' || lazyLoadTasks === '1';

    return this.searchService.universalSearch(
      query,
      limitNum,
      includeFactsBool,
      includeTasksBool,
      lazyLoadFactsBool,
      lazyLoadTasksBool,
      status,
    );
  }
}
