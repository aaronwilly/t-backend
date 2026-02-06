import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery } from '@nestjs/swagger';
import { FactService } from '../services/fact.service';
import { CreateFactDto } from '../dto/create-fact.dto';
import { UpdateFactDto } from '../dto/update-fact.dto';
import { QueryFactsDto } from '../dto/query-facts.dto';

@ApiTags('Facts')
@Controller('facts')
export class FactController {
  constructor(private readonly factService: FactService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new fact' })
  @ApiResponse({ status: 201, description: 'Fact created successfully' })
  @ApiResponse({ status: 400, description: 'Invalid fact data' })
  create(@Body() createFactDto: CreateFactDto) {
    return this.factService.create(createFactDto);
  }

  @Post('query')
  @ApiOperation({
    summary: 'Query facts with hierarchical inheritance',
    description:
      'Get facts based on reservation context or direct entity IDs with advanced filtering',
  })
  @ApiResponse({ status: 200, description: 'Facts retrieved successfully' })
  @ApiResponse({ status: 404, description: 'Reservation not found' })
  queryFacts(@Body() queryDto: QueryFactsDto) {
    return this.factService.queryFacts(queryDto);
  }

  @Get()
  @ApiOperation({ summary: 'Get all facts with pagination and filtering' })
  @ApiResponse({ status: 200, description: 'List of facts with pagination' })
  @ApiQuery({
    name: 'page',
    required: false,
    description: 'Page number (1-based)',
    type: Number,
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Number of items per page',
    type: Number,
  })
  @ApiQuery({
    name: 'search',
    required: false,
    description: 'Search text for title and content',
  })
  @ApiQuery({
    name: 'level',
    required: false,
    description: 'Filter by fact level',
  })
  @ApiQuery({
    name: 'category',
    required: false,
    description: 'Filter by category ID',
  })
  @ApiQuery({
    name: 'priority',
    required: false,
    description: 'Filter by priority',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    description: 'Filter by status',
  })
  @ApiQuery({
    name: 'sortBy',
    required: false,
    description: 'Sort by field',
  })
  @ApiQuery({
    name: 'sortOrder',
    required: false,
    description: 'Sort order (ASC or DESC)',
  })
  @ApiQuery({
    name: 'expired',
    required: false,
    description:
      "Filter by expiration status: 'yes' for expired, 'no' for not expired",
  })
  @ApiQuery({
    name: 'factIds',
    required: false,
    description: 'Filter by specific fact IDs (comma-separated)',
    type: String,
  })
  @ApiQuery({
    name: 'searchText',
    required: false,
    description: 'Alternative search text parameter for consistency',
  })
  @ApiQuery({
    name: 'id',
    required: false,
    description:
      'ID for the specified level (reservation, listing, multiunit, building, city)',
  })
  @ApiQuery({
    name: 'tags',
    required: false,
    description:
      'Filter by tags (comma-separated for multi-select, uses OR logic - returns facts matching ANY of the specified tags)',
    type: String,
    example: 'auto-generated,doorbot,wifi',
  })
  findAll(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('search') search?: string,
    @Query('level') level?: string,
    @Query('category') category?: string,
    @Query('priority') priority?: string,
    @Query('status') status?: string,
    @Query('sortBy') sortBy?: string,
    @Query('sortOrder') sortOrder?: string,
    @Query('expired') expired?: string,
    @Query('factIds') factIds?: string,
    @Query('searchText') searchText?: string,
    @Query('id') id?: string,
    @Query('tags') tags?: string,
  ) {
    const filter: any = {};

    if (search) filter.search = search;
    if (searchText) filter.searchText = searchText;
    if (level && level !== 'all') filter.level = level;
    if (category && category !== 'all') filter.category = category;
    if (priority && priority !== 'all') filter.priority = priority;
    if (status && status !== 'all') filter.status = status;
    if (expired && (expired === 'yes' || expired === 'no'))
      filter.expired = expired;
    if (factIds) {
      filter.factIds = factIds
        .split(',')
        .map((id) => id.trim())
        .filter((id) => id);
    }
    if (id) filter.id = id;
    if (tags) {
      filter.tags = tags
        .split(',')
        .map((tag) => tag.trim())
        .filter((tag) => tag);
    }

    return this.factService.findAll(filter, {
      page: page || 1,
      limit: limit || 10,
      sortBy: sortBy || 'created_at',
      sortOrder: sortOrder || 'DESC',
    });
  }

  @Get('tags/all')
  @ApiOperation({ summary: 'Get all unique tags from facts and answers' })
  @ApiResponse({
    status: 200,
    description: 'List of unique tags',
    schema: {
      type: 'object',
      properties: {
        tags: {
          type: 'array',
          items: { type: 'string' },
        },
      },
    },
  })
  getAllTags() {
    return this.factService.getAllUniqueTags();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get fact by ID' })
  @ApiResponse({ status: 200, description: 'Fact found' })
  @ApiResponse({ status: 404, description: 'Fact not found' })
  findOne(@Param('id') id: string) {
    return this.factService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update fact' })
  @ApiResponse({ status: 200, description: 'Fact updated successfully' })
  @ApiResponse({ status: 404, description: 'Fact not found' })
  update(@Param('id') id: string, @Body() updateFactDto: UpdateFactDto) {
    return this.factService.update(id, updateFactDto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Soft delete fact' })
  @ApiResponse({ status: 200, description: 'Fact deleted successfully' })
  @ApiResponse({ status: 404, description: 'Fact not found' })
  remove(@Param('id') id: string) {
    return this.factService.remove(id);
  }
}
