import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { ZendeskItemsService } from './zendesk-items.service';
import { CreateItemDto, UpdateItemDto, ItemDto } from './dto/item.dto';
import { FindItemsDto, ItemsResponseDto } from './dto/find-items.dto';
import { ItemOptionsResponseDto } from './dto/options.dto';
import {
  CreateItemViewDto,
  UpdateItemViewDto,
  ItemViewDto,
  ItemViewsResponseDto,
  SaveAsItemViewDto,
} from './dto/item-view.dto';

@ApiTags('Zendesk Items')
@Controller('zendesk-items')
export class ZendeskItemsController {
  constructor(private readonly zendeskItemsService: ZendeskItemsService) {}

  /**
   * Sanitizes and validates ID parameters to handle URL encoding and template literals
   */
  private sanitizeAndValidateId(id: string): number {
    // Handle URL decoding if needed
    let decodedId = id;
    try {
      decodedId = decodeURIComponent(id);
    } catch (error) {
      // If decoding fails, use original value
      decodedId = id;
    }

    // Check for common template literal patterns that indicate frontend routing issues
    if (
      decodedId.includes('{') ||
      decodedId.includes('}') ||
      decodedId === 'id'
    ) {
      throw new BadRequestException(
        `Invalid ID parameter: "${id}". This appears to be a template literal or placeholder. ` +
          `Please ensure the frontend is properly replacing route parameters with actual values.`,
      );
    }

    // Remove any non-numeric characters except for negative sign
    const cleanId = decodedId.replace(/[^\d-]/g, '');

    // Convert to number
    const numericId = parseInt(cleanId, 10);
    // Validate the result
    if (isNaN(numericId) || numericId <= 0) {
      throw new BadRequestException(
        `Invalid ID parameter: "${id}". Expected a positive integer, got "${decodedId}".`,
      );
    }

    return numericId;
  }

  @Post()
  @ApiOperation({ summary: 'Create a new item' })
  @ApiResponse({
    status: 201,
    description: 'Item created successfully',
    type: ItemDto,
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  async createItem(@Body() createItemDto: CreateItemDto): Promise<ItemDto> {
    return this.zendeskItemsService.createItem(createItemDto);
  }

  @Get()
  @ApiOperation({ summary: 'Get items with search and filtering' })
  @ApiResponse({
    status: 200,
    description: 'Items retrieved successfully',
    type: ItemsResponseDto,
  })
  async findItems(
    @Query() findItemsDto: FindItemsDto,
  ): Promise<ItemsResponseDto> {
    return this.zendeskItemsService.findItems(findItemsDto);
  }

  // ===============================
  // ITEM VIEW ENDPOINTS (must come BEFORE :id routes)
  // ===============================

  @Post('views')
  @ApiOperation({
    summary: 'Create a new item view',
    description: 'Create a saved view with filters for items',
  })
  @ApiResponse({
    status: 201,
    description: 'Item view created successfully',
    type: ItemViewDto,
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  async createItemView(
    @Body() createItemViewDto: CreateItemViewDto,
  ): Promise<ItemViewDto> {
    return this.zendeskItemsService.createItemView(createItemViewDto);
  }

  @Get('views')
  @ApiOperation({
    summary: 'Get all item views',
    description: 'Retrieve all saved item views',
  })
  @ApiResponse({
    status: 200,
    description: 'Item views retrieved successfully',
    type: ItemViewsResponseDto,
  })
  async getAllItemViews(): Promise<ItemViewsResponseDto> {
    return this.zendeskItemsService.getAllItemViews();
  }

  @Get('views/:id')
  @ApiOperation({ summary: 'Get item view by ID' })
  @ApiParam({ name: 'id', description: 'Item view ID' })
  @ApiResponse({
    status: 200,
    description: 'Item view retrieved successfully',
    type: ItemViewDto,
  })
  @ApiResponse({ status: 404, description: 'Item view not found' })
  @ApiResponse({ status: 400, description: 'Invalid ID parameter' })
  async getItemViewById(@Param('id') id: string): Promise<ItemViewDto> {
    const parsedId = this.sanitizeAndValidateId(id);
    return this.zendeskItemsService.getItemViewById(parsedId);
  }

  @Put('views/:id')
  @ApiOperation({
    summary: 'Update item view',
    description: 'Update an existing item view',
  })
  @ApiParam({ name: 'id', description: 'Item view ID' })
  @ApiResponse({
    status: 200,
    description: 'Item view updated successfully',
    type: ItemViewDto,
  })
  @ApiResponse({ status: 404, description: 'Item view not found' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  async updateItemView(
    @Param('id') id: string,
    @Body() updateItemViewDto: UpdateItemViewDto,
  ): Promise<ItemViewDto> {
    const parsedId = this.sanitizeAndValidateId(id);
    return this.zendeskItemsService.updateItemView(parsedId, updateItemViewDto);
  }

  @Post('views/:id/save-as')
  @ApiOperation({
    summary: 'Save existing view as a new view',
    description:
      'Creates a new view based on an existing one. You can override filters, name, description, etc.',
  })
  @ApiParam({ name: 'id', description: 'Source item view ID to duplicate' })
  @ApiResponse({
    status: 201,
    description: 'New item view created successfully',
    type: ItemViewDto,
  })
  @ApiResponse({ status: 404, description: 'Source item view not found' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  async saveAsItemView(
    @Param('id') id: string,
    @Body() saveAsDto: SaveAsItemViewDto,
  ): Promise<ItemViewDto> {
    const parsedId = this.sanitizeAndValidateId(id);
    return this.zendeskItemsService.saveAsItemView(parsedId, saveAsDto);
  }

  @Delete('views/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete item view' })
  @ApiParam({ name: 'id', description: 'Item view ID' })
  @ApiResponse({ status: 204, description: 'Item view deleted successfully' })
  @ApiResponse({ status: 404, description: 'Item view not found' })
  @ApiResponse({ status: 400, description: 'Invalid ID parameter' })
  async deleteItemView(@Param('id') id: string): Promise<void> {
    const parsedId = this.sanitizeAndValidateId(id);
    return this.zendeskItemsService.deleteItemView(parsedId);
  }

  @Get('views/:id/items')
  @ApiOperation({
    summary: 'Get items by view',
    description: 'Retrieve items filtered by a saved view',
  })
  @ApiParam({ name: 'id', description: 'Item view ID' })
  @ApiQuery({ name: 'page', required: false, description: 'Page number' })
  @ApiQuery({ name: 'limit', required: false, description: 'Items per page' })
  @ApiResponse({
    status: 200,
    description: 'Items retrieved successfully',
    type: ItemsResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Item view not found' })
  @ApiResponse({ status: 400, description: 'Invalid ID parameter' })
  async getItemsByView(
    @Param('id') id: string,
    @Query() additionalFilters?: FindItemsDto,
  ): Promise<ItemsResponseDto> {
    const parsedId = this.sanitizeAndValidateId(id);
    return this.zendeskItemsService.getItemsByView(parsedId, additionalFilters);
  }

  // ===============================
  // Other specific routes (before :id)
  // ===============================

  @Get('by-link/:linkId')
  @ApiOperation({ summary: 'Get items by link ID' })
  @ApiParam({
    name: 'linkId',
    description:
      'Link ID (multiunit_id, building_name, city_name, or internal_name)',
  })
  @ApiResponse({
    status: 200,
    description: 'Items retrieved successfully',
    type: [ItemDto],
  })
  async getItemsByLinkId(@Param('linkId') linkId: string): Promise<ItemDto[]> {
    return this.zendeskItemsService.getItemsByLinkId(linkId);
  }

  @Get('by-parent/:itemParent')
  @ApiOperation({ summary: 'Get items by parent type' })
  @ApiParam({
    name: 'itemParent',
    description: 'Item parent type (multiunit, building, city, property)',
  })
  @ApiResponse({
    status: 200,
    description: 'Items retrieved successfully',
    type: [ItemDto],
  })
  async getItemsByParent(
    @Param('itemParent') itemParent: string,
  ): Promise<ItemDto[]> {
    return this.zendeskItemsService.getItemsByParent(itemParent);
  }

  @Get('options/dropdown')
  @ApiOperation({ summary: 'Get dropdown options for item creation form' })
  @ApiResponse({
    status: 200,
    description: 'Dropdown options retrieved successfully',
    type: ItemOptionsResponseDto,
  })
  async getDropdownOptions(): Promise<ItemOptionsResponseDto> {
    return this.zendeskItemsService.getDropdownOptions();
  }

  // ===============================
  // CATEGORY AND TAG MANAGEMENT ENDPOINTS
  // ===============================

  @Post('categories')
  @ApiOperation({ summary: 'Create a new item category' })
  @ApiResponse({ status: 201, description: 'Category created successfully' })
  @ApiResponse({
    status: 400,
    description: 'Bad request or category already exists',
  })
  async createCategory(
    @Body('name') name: string,
  ): Promise<{ id: number; name: string }> {
    if (!name || !name.trim()) {
      throw new BadRequestException('Category name is required');
    }
    return this.zendeskItemsService.createCategory(name.trim());
  }

  @Get('categories')
  @ApiOperation({ summary: 'Get all item categories' })
  @ApiResponse({
    status: 200,
    description: 'Categories retrieved successfully',
  })
  async getAllCategories(): Promise<
    { id: number; name: string; count: number }[]
  > {
    return this.zendeskItemsService.getAllCategories();
  }

  @Delete('categories/:name')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an item category' })
  @ApiParam({ name: 'name', description: 'Category name' })
  @ApiResponse({ status: 204, description: 'Category deleted successfully' })
  @ApiResponse({ status: 404, description: 'Category not found' })
  async deleteCategory(@Param('name') name: string): Promise<void> {
    return this.zendeskItemsService.deleteCategory(name);
  }

  @Post('tags')
  @ApiOperation({ summary: 'Create new item tags' })
  @ApiResponse({ status: 201, description: 'Tags created successfully' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  async createTags(
    @Body('tags') tags: string[],
  ): Promise<{ created: string[]; existing: string[] }> {
    if (!Array.isArray(tags) || tags.length === 0) {
      throw new BadRequestException('Tags array is required');
    }
    return this.zendeskItemsService.createTags(
      tags.map((t) => t.trim()).filter((t) => t),
    );
  }

  @Get('tags')
  @ApiOperation({ summary: 'Get all item tags' })
  @ApiResponse({ status: 200, description: 'Tags retrieved successfully' })
  async getAllTags(): Promise<{ id: number; name: string; count: number }[]> {
    return this.zendeskItemsService.getAllTags();
  }

  @Delete('tags/:name')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an item tag' })
  @ApiParam({ name: 'name', description: 'Tag name' })
  @ApiResponse({ status: 204, description: 'Tag deleted successfully' })
  @ApiResponse({ status: 404, description: 'Tag not found' })
  async deleteTag(@Param('name') name: string): Promise<void> {
    return this.zendeskItemsService.deleteTag(name);
  }

  // ===============================
  // Parameterized routes (MUST be last)
  // ===============================

  @Get(':id')
  @ApiOperation({ summary: 'Get item by ID' })
  @ApiParam({ name: 'id', description: 'Item ID' })
  @ApiResponse({
    status: 200,
    description: 'Item retrieved successfully',
    type: ItemDto,
  })
  @ApiResponse({ status: 404, description: 'Item not found' })
  @ApiResponse({ status: 400, description: 'Invalid ID parameter' })
  async getItemById(@Param('id') id: string): Promise<ItemDto> {
    // Sanitize and validate ID parameter
    const sanitizedId = this.sanitizeAndValidateId(id);
    return this.zendeskItemsService.getItemById(sanitizedId);
  }

  @Get(':id/location-logs')
  @ApiOperation({ summary: 'Get location change logs for an item' })
  @ApiParam({ name: 'id', description: 'Item DB ID' })
  @ApiResponse({ status: 200, description: 'Logs retrieved successfully' })
  @ApiResponse({ status: 400, description: 'Invalid ID parameter' })
  async getItemLocationLogs(@Param('id') id: string): Promise<any[]> {
    // Sanitize and validate ID parameter
    const sanitizedId = this.sanitizeAndValidateId(id);
    return this.zendeskItemsService.getItemLocationLogsById(sanitizedId);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update item by ID' })
  @ApiParam({ name: 'id', description: 'Item ID' })
  @ApiResponse({
    status: 200,
    description: 'Item updated successfully',
    type: ItemDto,
  })
  @ApiResponse({ status: 404, description: 'Item not found' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  async updateItem(
    @Param('id') id: string,
    @Body() updateItemDto: UpdateItemDto,
  ): Promise<ItemDto> {
    // Sanitize and validate ID parameter
    const sanitizedId = this.sanitizeAndValidateId(id);
    return this.zendeskItemsService.updateItem(sanitizedId, updateItemDto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete item by ID' })
  @ApiParam({ name: 'id', description: 'Item ID' })
  @ApiResponse({ status: 204, description: 'Item deleted successfully' })
  @ApiResponse({ status: 404, description: 'Item not found' })
  @ApiResponse({ status: 400, description: 'Invalid ID parameter' })
  async deleteItem(@Param('id') id: string): Promise<void> {
    // Sanitize and validate ID parameter
    const sanitizedId = this.sanitizeAndValidateId(id);
    return await this.zendeskItemsService.deleteItem(sanitizedId);
  }
}
