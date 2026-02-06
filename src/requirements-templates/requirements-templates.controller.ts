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
  UseInterceptors,
  UploadedFiles,
  BadRequestException,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiQuery,
  ApiConsumes,
  ApiBody,
} from '@nestjs/swagger';
import { RequirementsTemplatesService } from './requirements-templates.service';
import { S3UploadService } from '../tasks/services/s3-upload.service';
import {
  CreateRequirementsTemplateDto,
  UpdateRequirementsTemplateDto,
  AttachRequirementsTemplateDto,
  UpdateRequirementFulfillmentDto,
  RequirementsTemplatesQueryDto,
  UploadFilesDto,
} from './dto';
import {
  RequirementsTemplate,
  TaskRequirements,
  RequirementFulfillment,
} from './entities';

@ApiTags('Requirements Templates')
@Controller('api')
export class RequirementsTemplatesController {
  constructor(
    private readonly requirementsTemplatesService: RequirementsTemplatesService,
    private readonly s3UploadService: S3UploadService,
  ) {}

  // Requirements Templates Management

  @Get('requirements-templates')
  @ApiOperation({ summary: 'Get all requirements templates' })
  @ApiQuery({
    name: 'category',
    required: false,
    description: 'Filter by category',
  })
  @ApiQuery({
    name: 'is_active',
    required: false,
    description: 'Filter by active status',
  })
  @ApiQuery({
    name: 'search',
    required: false,
    description: 'Search by name or description',
  })
  @ApiQuery({
    name: 'page',
    required: false,
    description: 'Page number for pagination',
  })
  @ApiQuery({ name: 'limit', required: false, description: 'Items per page' })
  @ApiResponse({
    status: 200,
    description: 'Requirements templates retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        templates: {
          type: 'array',
          items: { $ref: '#/components/schemas/RequirementsTemplate' },
        },
        total: { type: 'number' },
        page: { type: 'number' },
        limit: { type: 'number' },
        total_pages: { type: 'number' },
      },
    },
  })
  async findAllTemplates(@Query() query: RequirementsTemplatesQueryDto) {
    return await this.requirementsTemplatesService.findAllTemplates(query);
  }

  @Get('requirements-templates/:id')
  @ApiOperation({ summary: 'Get single requirements template' })
  @ApiParam({ name: 'id', description: 'Requirements template ID' })
  @ApiResponse({
    status: 200,
    description: 'Requirements template retrieved successfully',
    type: RequirementsTemplate,
  })
  @ApiResponse({
    status: 404,
    description: 'Requirements template not found',
  })
  async findOneTemplate(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<RequirementsTemplate> {
    return await this.requirementsTemplatesService.findOneTemplate(id);
  }

  @Post('requirements-templates')
  @ApiOperation({ summary: 'Create requirements template' })
  @ApiResponse({
    status: 201,
    description: 'Requirements template created successfully',
    type: RequirementsTemplate,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid input data',
  })
  async createTemplate(
    @Body() createDto: CreateRequirementsTemplateDto,
    // TODO: Extract user ID from JWT token when auth is implemented
    // @CurrentUser() user: User,
  ): Promise<RequirementsTemplate> {
    return await this.requirementsTemplatesService.createTemplate(
      createDto,
      // user?.id,
    );
  }

  @Put('requirements-templates/:id')
  @ApiOperation({ summary: 'Update requirements template' })
  @ApiParam({ name: 'id', description: 'Requirements template ID' })
  @ApiResponse({
    status: 200,
    description: 'Requirements template updated successfully',
    type: RequirementsTemplate,
  })
  @ApiResponse({
    status: 404,
    description: 'Requirements template not found',
  })
  async updateTemplate(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateDto: UpdateRequirementsTemplateDto,
    // TODO: Extract user ID from JWT token when auth is implemented
    // @CurrentUser() user: User,
  ): Promise<RequirementsTemplate> {
    return await this.requirementsTemplatesService.updateTemplate(
      id,
      updateDto,
      // user?.id,
    );
  }

  @Delete('requirements-templates/:id')
  @ApiOperation({ summary: 'Delete requirements template' })
  @ApiParam({ name: 'id', description: 'Requirements template ID' })
  @ApiResponse({
    status: 200,
    description: 'Requirements template deleted successfully',
    schema: {
      type: 'object',
      properties: {
        message: { type: 'string' },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Requirements template not found',
  })
  @ApiResponse({
    status: 409,
    description: 'Cannot delete template - it is being used by tasks',
  })
  async deleteTemplate(@Param('id', ParseIntPipe) id: number) {
    await this.requirementsTemplatesService.deleteTemplate(id);
    return { message: 'Requirements template deleted successfully' };
  }

  // Task Requirements Management

  @Post('tasks/:task_id/requirements-template')
  @ApiOperation({ summary: 'Attach requirements template to task' })
  @ApiParam({ name: 'task_id', description: 'Task ID' })
  @ApiResponse({
    status: 201,
    description: 'Requirements template attached successfully',
    type: TaskRequirements,
  })
  @ApiResponse({
    status: 404,
    description: 'Task or requirements template not found',
  })
  @ApiResponse({
    status: 409,
    description: 'Task already has a requirements template attached',
  })
  async attachTemplateToTask(
    @Param('task_id', ParseIntPipe) taskId: number,
    @Body() attachDto: AttachRequirementsTemplateDto,
  ): Promise<TaskRequirements> {
    return await this.requirementsTemplatesService.attachTemplateToTask(
      taskId,
      attachDto,
    );
  }

  @Get('tasks/:task_id/requirements')
  @ApiOperation({ summary: 'Get task requirements' })
  @ApiParam({ name: 'task_id', description: 'Task ID' })
  @ApiResponse({
    status: 200,
    description: 'Task requirements retrieved successfully',
    type: TaskRequirements,
  })
  @ApiResponse({
    status: 404,
    description: 'Task requirements not found',
  })
  async getTaskRequirements(
    @Param('task_id', ParseIntPipe) taskId: number,
  ): Promise<TaskRequirements> {
    return await this.requirementsTemplatesService.getTaskRequirements(taskId);
  }

  @Put('tasks/:task_id/requirements/fulfillments/:requirement_item_id')
  @ApiOperation({ summary: 'Update requirement fulfillment' })
  @ApiParam({ name: 'task_id', description: 'Task ID' })
  @ApiParam({ name: 'requirement_item_id', description: 'Requirement item ID' })
  @ApiResponse({
    status: 200,
    description: 'Requirement fulfillment updated successfully',
    type: RequirementFulfillment,
  })
  @ApiResponse({
    status: 404,
    description: 'Task requirements or requirement item not found',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid requirement value',
  })
  async updateRequirementFulfillment(
    @Param('task_id', ParseIntPipe) taskId: number,
    @Param('requirement_item_id', ParseIntPipe) requirementItemId: number,
    @Body() updateDto: UpdateRequirementFulfillmentDto,
    // TODO: Extract user ID from JWT token when auth is implemented
    // @CurrentUser() user: User,
  ): Promise<RequirementFulfillment> {
    return await this.requirementsTemplatesService.updateRequirementFulfillment(
      taskId,
      requirementItemId,
      updateDto,
      // user?.id,
    );
  }

  @Delete('tasks/:task_id/requirements-template')
  @ApiOperation({ summary: 'Detach requirements template from task' })
  @ApiParam({ name: 'task_id', description: 'Task ID' })
  @ApiResponse({
    status: 200,
    description: 'Requirements template detached successfully',
    schema: {
      type: 'object',
      properties: {
        message: { type: 'string' },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Task requirements not found',
  })
  async detachTemplateFromTask(@Param('task_id', ParseIntPipe) taskId: number) {
    await this.requirementsTemplatesService.detachTemplateFromTask(taskId);
    return { message: 'Requirements template detached from task successfully' };
  }

  // File Upload for Photo Requirements

  @Post('requirements/upload')
  @ApiOperation({ summary: 'Upload files for photo requirements to S3' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    description: 'Files to upload along with task and requirement item IDs',
    schema: {
      type: 'object',
      properties: {
        files: {
          type: 'array',
          items: {
            type: 'string',
            format: 'binary',
          },
        },
        task_id: {
          type: 'string',
          description: 'Task ID the files belong to',
        },
        requirement_item_id: {
          type: 'string',
          description: 'Requirement item ID the files are for',
        },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description: 'Files uploaded successfully to S3',
    schema: {
      type: 'object',
      properties: {
        urls: {
          type: 'array',
          items: { type: 'string' },
          description: 'Array of S3 file URLs',
        },
        metadata: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              url: { type: 'string' },
              filename: { type: 'string' },
              size: { type: 'number' },
              contentType: { type: 'string' },
            },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid file upload or missing parameters',
  })
  @UseInterceptors(FilesInterceptor('files', 10)) // Max 10 files
  async uploadFiles(
    @UploadedFiles() files: Express.Multer.File[],
    @Body() uploadDto: UploadFilesDto,
  ) {
    if (!files || files.length === 0) {
      throw new BadRequestException('No files provided');
    }

    // Upload files to S3 with organized folder structure
    const uploadedFiles = await this.s3UploadService.uploadMultipleFiles(
      files,
      'requirement-attachments',
      `task-${uploadDto.task_id}-item`,
      uploadDto.requirement_item_id,
    );

    // Extract URLs for backward compatibility
    const urls = uploadedFiles.map((file) => file.url);

    return {
      urls,
      metadata: uploadedFiles,
    };
  }

  // Utility endpoint to check if task can be completed
  @Get('tasks/:task_id/can-complete')
  @ApiOperation({
    summary: 'Check if task can be completed based on requirements',
  })
  @ApiParam({ name: 'task_id', description: 'Task ID' })
  @ApiResponse({
    status: 200,
    description: 'Task completion status retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        can_complete: { type: 'boolean' },
      },
    },
  })
  async canTaskBeCompleted(@Param('task_id', ParseIntPipe) taskId: number) {
    const canComplete =
      await this.requirementsTemplatesService.canTaskBeCompleted(taskId);
    return { can_complete: canComplete };
  }
}
