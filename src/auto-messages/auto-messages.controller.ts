import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  ParseIntPipe,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiQuery,
  ApiParam,
  ApiBody,
} from '@nestjs/swagger';
import { AutoMessagesService } from './auto-messages.service';
import {
  GetAutoMessagesQueryDto,
  GetAutoMessagesResponseDto,
  AutoMessageBackupDto,
} from './dto/auto-message-backup.dto';
import { CreateAutoMessagesDto } from './dto/create-auto-messages.dto';
import { UpdateAutoMessagesDto } from './dto/update-auto-messages.dto';
import { RemoveAutoMessagesDto } from './dto/remove-auto-messages.dto';

@ApiTags('auto-messages')
@Controller('auto-messages')
export class AutoMessagesController {
  constructor(private readonly autoMessagesService: AutoMessagesService) {}

  @Get()
  @ApiOperation({
    summary: 'Get all auto messages with pagination and filtering',
    description:
      'Retrieve a list of auto messages from backup table with support for filtering, searching, and pagination.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Auto messages retrieved successfully',
    type: GetAutoMessagesResponseDto,
  })
  @ApiQuery({
    name: 'page',
    required: false,
    description: 'Page number',
    type: Number,
    example: 1,
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Items per page',
    type: Number,
    example: 10,
  })
  @ApiQuery({
    name: 'pivot_point',
    required: false,
    description: 'Filter by pivot point',
    type: String,
  })
  @ApiQuery({
    name: 'template_name',
    required: false,
    description: 'Filter by template name',
    type: String,
  })
  @ApiQuery({
    name: 'channels',
    required: false,
    description: 'Filter by channels',
    type: String,
  })
  @ApiQuery({
    name: 'multiunit_id',
    required: false,
    description: 'Filter by multiunit ID',
    type: String,
  })
  @ApiQuery({
    name: 'search',
    required: false,
    description: 'Search in subject or template name',
    type: String,
  })
  @ApiQuery({
    name: 'sort_by',
    required: false,
    description: 'Sort field',
    type: String,
  })
  @ApiQuery({
    name: 'sort_order',
    required: false,
    description: 'Sort order (ASC/DESC)',
    type: String,
  })
  async findAll(
    @Query() query: GetAutoMessagesQueryDto,
  ): Promise<GetAutoMessagesResponseDto> {
    return this.autoMessagesService.findAll(query);
  }

  @Post()
  @ApiOperation({
    summary: 'Create a new auto message',
    description:
      'Create a new auto message in the backup table. Channels field defaults to "all" if not provided.',
  })
  @ApiBody({ type: CreateAutoMessagesDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Auto message created successfully',
    type: AutoMessageBackupDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid input data',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Auto message with similar configuration already exists',
  })
  async create(
    @Body() createAutoMessagesDto: CreateAutoMessagesDto,
  ): Promise<AutoMessageBackupDto> {
    return this.autoMessagesService.create(createAutoMessagesDto);
  }

  @Get('stats')
  @ApiOperation({
    summary: 'Get auto messages statistics',
    description:
      'Get aggregated statistics about auto messages including counts by status, expiration, and unique values.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Statistics retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        total_messages: {
          type: 'number',
          description: 'Total number of auto messages',
        },
        active_messages: {
          type: 'number',
          description: 'Number of active messages',
        },
        inactive_messages: {
          type: 'number',
          description: 'Number of inactive messages',
        },
        non_expired_messages: {
          type: 'number',
          description: 'Number of non-expired messages',
        },
        expired_messages: {
          type: 'number',
          description: 'Number of expired messages',
        },
        unique_pivot_points: {
          type: 'number',
          description: 'Number of unique pivot points',
        },
        unique_buildings: {
          type: 'number',
          description: 'Number of unique buildings',
        },
        unique_templates: {
          type: 'number',
          description: 'Number of unique templates',
        },
      },
    },
  })
  async getStats() {
    return this.autoMessagesService.getStats();
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get auto message by ID',
    description: 'Retrieve a specific auto message by its ID.',
  })
  @ApiParam({
    name: 'id',
    required: true,
    description: 'Auto message ID',
    type: Number,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Auto message retrieved successfully',
    type: AutoMessageBackupDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Auto message not found',
  })
  async findOne(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<AutoMessageBackupDto> {
    return this.autoMessagesService.findOne(id);
  }

  @Put(':id')
  @ApiOperation({
    summary: 'Update an auto message',
    description: 'Update an existing auto message by ID.',
  })
  @ApiParam({
    name: 'id',
    required: true,
    description: 'Auto message ID',
    type: Number,
  })
  @ApiBody({ type: UpdateAutoMessagesDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Auto message updated successfully',
    type: AutoMessageBackupDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Auto message not found',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid input data',
  })
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateAutoMessagesDto: UpdateAutoMessagesDto,
  ): Promise<AutoMessageBackupDto> {
    return this.autoMessagesService.update(id, updateAutoMessagesDto);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Remove an auto message',
    description: 'Remove (hard delete) an auto message from the database.',
  })
  @ApiParam({
    name: 'id',
    required: true,
    description: 'Auto message ID',
    type: Number,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Auto message removed successfully',
    schema: {
      type: 'object',
      properties: {
        message: {
          type: 'string',
          example: 'Auto message removed successfully',
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Auto message not found',
  })
  async remove(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<{ message: string }> {
    return this.autoMessagesService.remove(id);
  }
}
