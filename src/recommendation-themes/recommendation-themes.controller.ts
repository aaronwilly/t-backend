import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  HttpCode,
  HttpStatus,
  Res,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiQuery,
  ApiParam,
  ApiBody,
} from '@nestjs/swagger';
import { Response } from 'express';
import { RecommendationThemesService } from './recommendation-themes.service';
import {
  CreateRecommendationThemeDto,
  UpdateRecommendationThemeDto,
} from './dto';
import { ThemeStatus } from './schemas/recommendation-theme.schema';

@ApiTags('Recommendation Themes')
@Controller('recommendation-themes')
export class RecommendationThemesController {
  constructor(private readonly themesService: RecommendationThemesService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new recommendation theme' })
  @ApiResponse({ status: 201, description: 'Theme created successfully' })
  @ApiResponse({ status: 400, description: 'Invalid theme data' })
  create(@Body() createDto: CreateRecommendationThemeDto) {
    return this.themesService.create(createDto);
  }

  @Get()
  @ApiOperation({ summary: 'Get all themes with pagination and filtering' })
  @ApiResponse({ status: 200, description: 'List of themes with pagination' })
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
    description: 'Search text for name, description, and author',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    description: 'Filter by status',
    enum: ThemeStatus,
  })
  @ApiQuery({
    name: 'isActive',
    required: false,
    description: 'Filter by active status',
    type: Boolean,
  })
  @ApiQuery({
    name: 'tags',
    required: false,
    description: 'Filter by tags (comma-separated)',
    type: String,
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
  findAll(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('search') search?: string,
    @Query('status') status?: ThemeStatus,
    @Query('isActive') isActive?: string,
    @Query('tags') tags?: string,
    @Query('sortBy') sortBy?: string,
    @Query('sortOrder') sortOrder?: 'ASC' | 'DESC',
  ) {
    const filter: any = {};

    if (search) filter.search = search;
    if (status) filter.status = status;
    if (isActive !== undefined && isActive !== '') {
      filter.isActive = isActive === 'true';
    }
    if (tags) {
      filter.tags = tags
        .split(',')
        .map((tag) => tag.trim())
        .filter((tag) => tag);
    }

    return this.themesService.findAll(filter, {
      page: page || 1,
      limit: limit || 10,
      sortBy: sortBy || 'created_at',
      sortOrder: sortOrder || 'DESC',
    });
  }

  @Get('active')
  @ApiOperation({ summary: 'Get all active themes' })
  @ApiResponse({ status: 200, description: 'List of active themes' })
  findActive() {
    return this.themesService.findActive();
  }

  @Get('tags/all')
  @ApiOperation({ summary: 'Get all unique tags from themes' })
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
    return this.themesService.getAllUniqueTags();
  }

  @Get('by-name/:name')
  @ApiOperation({ summary: 'Get theme by name' })
  @ApiParam({ name: 'name', description: 'Theme name' })
  @ApiResponse({ status: 200, description: 'Theme found' })
  @ApiResponse({ status: 404, description: 'Theme not found' })
  findByName(@Param('name') name: string) {
    return this.themesService.findByName(name);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get theme by ID' })
  @ApiParam({ name: 'id', description: 'Theme ID' })
  @ApiResponse({ status: 200, description: 'Theme found' })
  @ApiResponse({ status: 404, description: 'Theme not found' })
  findOne(@Param('id') id: string) {
    return this.themesService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update theme' })
  @ApiParam({ name: 'id', description: 'Theme ID' })
  @ApiResponse({ status: 200, description: 'Theme updated successfully' })
  @ApiResponse({ status: 404, description: 'Theme not found' })
  update(
    @Param('id') id: string,
    @Body() updateDto: UpdateRecommendationThemeDto,
  ) {
    return this.themesService.update(id, updateDto);
  }

  @Post(':id/duplicate')
  @ApiOperation({ summary: 'Duplicate a theme' })
  @ApiParam({ name: 'id', description: 'Theme ID to duplicate' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'New name for the duplicate (optional)',
        },
      },
    },
    required: false,
  })
  @ApiResponse({ status: 201, description: 'Theme duplicated successfully' })
  @ApiResponse({ status: 404, description: 'Original theme not found' })
  duplicate(@Param('id') id: string, @Body('name') newName?: string) {
    return this.themesService.duplicate(id, newName);
  }

  @Post(':id/increment-version')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Increment theme version' })
  @ApiParam({ name: 'id', description: 'Theme ID' })
  @ApiResponse({ status: 200, description: 'Version incremented successfully' })
  @ApiResponse({ status: 404, description: 'Theme not found' })
  incrementVersion(@Param('id') id: string) {
    return this.themesService.incrementVersion(id);
  }

  @Delete(':id/soft')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft delete theme (archive)' })
  @ApiParam({ name: 'id', description: 'Theme ID' })
  @ApiResponse({ status: 204, description: 'Theme archived successfully' })
  @ApiResponse({ status: 404, description: 'Theme not found' })
  softDelete(@Param('id') id: string) {
    return this.themesService.softDelete(id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Permanently delete theme' })
  @ApiParam({ name: 'id', description: 'Theme ID' })
  @ApiResponse({ status: 204, description: 'Theme deleted successfully' })
  @ApiResponse({ status: 404, description: 'Theme not found' })
  remove(@Param('id') id: string) {
    return this.themesService.remove(id);
  }

  @Post('preview')
  @ApiOperation({ summary: 'Preview a theme template with dummy data' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        template: {
          type: 'string',
          description: 'Handlebars HTML template to preview',
        },
      },
      required: ['template'],
    },
  })
  @ApiResponse({ status: 200, description: 'Rendered HTML preview' })
  @ApiResponse({ status: 400, description: 'Invalid template' })
  async preview(@Body('template') template: string, @Res() res: Response) {
    const html = await this.themesService.previewTemplate(template);
    res.setHeader('Content-Type', 'text/html');
    res.send(html);
  }
}
