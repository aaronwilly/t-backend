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
import { MessageTemplatesService } from './message-templates.service';
import {
  GetMessageTemplatesQueryDto,
  GetMessageTemplatesResponseDto,
  MessageTemplateDto,
} from './dto/message-template.dto';
import { CreateMessageTemplateDto } from './dto/create-message-template.dto';
import { UpdateMessageTemplateDto } from './dto/update-message-template.dto';

@ApiTags('message-templates')
@Controller('message-templates')
export class MessageTemplatesController {
  constructor(
    private readonly messageTemplatesService: MessageTemplatesService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Get all message templates with pagination and filtering',
    description:
      'Retrieve a list of message templates with support for filtering, searching, and pagination.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Message templates retrieved successfully',
    type: GetMessageTemplatesResponseDto,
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
    name: 'template_name',
    required: false,
    description: 'Filter by template name',
    type: String,
  })
  @ApiQuery({
    name: 'subject',
    required: false,
    description: 'Filter by subject',
    type: String,
  })
  @ApiQuery({
    name: 'message_type',
    required: false,
    description: 'Filter by message type',
    type: String,
  })
  @ApiQuery({
    name: 'search',
    required: false,
    description: 'Search in template name, subject, or message content',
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
    @Query() query: GetMessageTemplatesQueryDto,
  ): Promise<GetMessageTemplatesResponseDto> {
    return this.messageTemplatesService.findAll(query);
  }

  @Get('stats')
  @ApiOperation({
    summary: 'Get message templates statistics',
    description:
      'Get aggregated statistics about message templates including counts by type, SMS/email, and unique values.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Statistics retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        total_templates: {
          type: 'number',
          description: 'Total number of message templates',
        },
        sms_templates: {
          type: 'number',
          description: 'Number of SMS templates',
        },
        email_templates: {
          type: 'number',
          description: 'Number of email templates',
        },
        unique_categories: {
          type: 'number',
          description: 'Number of unique message categories',
        },
        unique_types: {
          type: 'number',
          description: 'Number of unique message types',
        },
        unique_template_names: {
          type: 'number',
          description: 'Number of unique template names',
        },
      },
    },
  })
  async getStats() {
    return this.messageTemplatesService.getStats();
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get message template by ID',
    description: 'Retrieve a specific message template by its ID.',
  })
  @ApiParam({
    name: 'id',
    required: true,
    description: 'Message template ID',
    type: Number,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Message template retrieved successfully',
    type: MessageTemplateDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Message template not found',
  })
  async findOne(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<MessageTemplateDto> {
    return this.messageTemplatesService.findOne(id);
  }

  @Post()
  @ApiOperation({
    summary: 'Create a new message template',
    description: 'Create a new message template in the backup table.',
  })
  @ApiBody({ type: CreateMessageTemplateDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Message template created successfully',
    type: MessageTemplateDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid input data',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'Message template with similar configuration already exists',
  })
  async create(
    @Body() createMessageTemplateDto: CreateMessageTemplateDto,
  ): Promise<MessageTemplateDto> {
    return this.messageTemplatesService.create(createMessageTemplateDto);
  }

  @Put(':id')
  @ApiOperation({
    summary: 'Update a message template',
    description: 'Update an existing message template by ID.',
  })
  @ApiParam({
    name: 'id',
    required: true,
    description: 'Message template ID',
    type: Number,
  })
  @ApiBody({ type: UpdateMessageTemplateDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Message template updated successfully',
    type: MessageTemplateDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Message template not found',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid input data',
  })
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateMessageTemplateDto: UpdateMessageTemplateDto,
  ): Promise<MessageTemplateDto> {
    return this.messageTemplatesService.update(id, updateMessageTemplateDto);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Delete a message template',
    description:
      'Delete (hard delete) a message template from the backup table.',
  })
  @ApiParam({
    name: 'id',
    required: true,
    description: 'Message template ID',
    type: Number,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Message template deleted successfully',
    schema: {
      type: 'object',
      properties: {
        message: {
          type: 'string',
          example: 'Message template deleted successfully',
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Message template not found',
  })
  async remove(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<{ message: string }> {
    return this.messageTemplatesService.remove(id);
  }
}
