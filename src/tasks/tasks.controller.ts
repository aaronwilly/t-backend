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
  UseGuards,
  BadRequestException,
  Patch,
  UseInterceptors,
  UploadedFiles,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBearerAuth,
  ApiConsumes,
  ApiBody,
  ApiQuery,
} from '@nestjs/swagger';
import { TasksService } from './tasks.service';
import { CreateTaskDto, UpdateTaskDto, TaskDto } from './dto/task.dto';
import {
  CreateCommentDto,
  UpdateCommentDto,
  CommentDto,
  CommentsResponseDto,
  FindCommentsDto,
} from './dto/comment.dto';
import { FindTasksDto, TasksResponseDto } from './dto/find-tasks.dto';
import { TaskOptionsResponseDto } from './dto/options.dto';
import {
  UpdateSubcategoryDto,
  SubcategoriesListDto,
  DeleteSubcategoryDto,
} from './dto/subcategory-management.dto';
import {
  UpdateTagDto,
  TagsListDto,
  DeleteTagDto,
} from './dto/tag-management.dto';
import {
  CreateTaskTemplateDto,
  UpdateTaskTemplateDto,
  TaskTemplateDto,
  TaskTemplatesResponseDto,
} from './dto/task-template.dto';
import {
  CreateTaskViewDto,
  UpdateTaskViewDto,
  TaskViewDto,
  TaskViewsResponseDto,
  SaveAsTaskViewDto,
} from './dto/task-view.dto';
import {
  CreateTaskPageDto,
  UpdateTaskPageDto,
  TaskPageDto,
  TaskPagesResponseDto,
} from './dto/task-page.dto';
import { Roles } from '../auth/role/roles.decorator';
import { Role } from '../auth/enums/role.enum';
import { TaskPriority, TaskStatus } from './entities/task.entity';
import { GetUser } from '../decorators/get-user.decorator';
import { JwtSimplifiedGuard } from 'src/reservation-history/auth/jwt-simplified.guard';

@ApiTags('Tasks')
@Controller('tasks')
@UseGuards(JwtSimplifiedGuard)
@ApiBearerAuth()
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Post()
  @Roles(Role.Admin)
  @ApiOperation({
    summary: '📋 Create a new task with optional file attachments',
    description: `
    ## Create Task Endpoint
    
    Use this endpoint to create any type of task in the system, including unassigned tasks (e.g., from Breezeway).
    
    ### 📚 HOW TO USE:
    
    1. **Get dropdown options first**: Call \`GET /tasks/options/dropdown\` to get all available options for:
       - Users (with their IDs)
       - Priorities
       - Categories
       - Task Parents
       - Link IDs
    
    2. **Fill in required fields**:
       - \`priority\`: Task priority level
       - \`category\`: Task category
       - \`name\`: Task title
       - \`description\`: Detailed description
    
    3. **Optional fields** (for property/building assignment):
       - \`link_id\`: MUST BE A STRING (e.g., "12345" not 12345) - Omit for unassigned tasks
       - \`task_parent\`: Type of entity the task is linked to - Omit for unassigned tasks
       - \`subcategory\`: More specific classification
       - \`tags\`: Array of tags for filtering
       - \`engagement_status\`: Current engagement state
       - \`files\`: Upload attachments (images, PDFs, etc.)
    
    ### 🆓 UNASSIGNED TASKS:
    - For tasks not linked to any property/building (e.g., Breezeway tasks), simply omit \`link_id\` and \`task_parent\`
    - These tasks will appear in the system without property/building assignment
    
    ### 🔧 CONTENT TYPE:
    - Use \`multipart/form-data\` for file uploads
    - Use \`application/json\` if no files are being uploaded
    
    ### 📎 FILE ATTACHMENTS:
    - Max file size: 10MB per file
    - Max files: 5 per task
    - Supported types: Images (JPEG, PNG, GIF), PDFs, Documents
    - Files are automatically uploaded to S3
    
    ### ⚠️ COMMON MISTAKES:
    - ❌ Sending link_id as number: \`12345\`
    - ✅ Always send link_id as string: \`"12345"\`
    - ❌ Not checking dropdown API for valid IDs
    - ✅ Use dropdown API to get valid user IDs and options
    `,
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['priority', 'description', 'category', 'name'],
      properties: {
        task_id: {
          type: 'string',
          description: 'External task ID (optional)',
          example: 'TASK-12345',
        },
        auto_generated: {
          type: 'boolean',
          description: 'Flag if task is auto-generated (optional)',
          example: false,
        },
        link_id: {
          type: 'string',
          description:
            '⚠️ OPTIONAL - Can be omitted for unassigned tasks (e.g., Breezeway). MUST BE STRING if provided! Use dropdown API to get valid IDs. For reservation use reservation_id, for building use building_name, etc.',
          example: '12345',
        },
        task_parent: {
          type: 'string',
          enum: [
            'company',
            'reservation',
            'multiunit',
            'building',
            'city',
            'internal_name',
          ],
          description:
            '⚠️ OPTIONAL - Can be omitted for unassigned tasks. Type of entity the task is linked to. Use dropdown API: GET /tasks/options/dropdown',
          example: 'reservation',
        },
        assigned_user_id: {
          type: 'string',
          description:
            'MongoDB User ID. Get from dropdown API: GET /tasks/options/dropdown → userOptions[].id',
          example: '507f1f77bcf86cd799439011',
        },
        priority: {
          type: 'string',
          enum: ['urgent', 'high', 'medium', 'low', 'watch'],
          description:
            'Task priority. Options: urgent (immediate), high, medium, low, watch (monitoring). Use dropdown API for full list.',
          example: 'high',
        },
        description: {
          type: 'string',
          description: 'Detailed task description',
          example:
            'HVAC system in unit 205 needs immediate repair. Tenant reported loud noises and no cooling.',
        },
        due_date: {
          type: 'string',
          format: 'date-time',
          description: 'Task due date (ISO 8601)',
          example: '2025-10-20T17:00:00Z',
        },
        start_date: {
          type: 'string',
          format: 'date-time',
          description: 'Task start date (ISO 8601)',
          example: '2025-10-15T09:00:00Z',
        },
        category: {
          type: 'string',
          enum: [
            'housekeeping',
            'maintenance',
            'guest_satisfaction',
            'quick_alert',
            'general',
          ],
          description:
            'Task category. Use dropdown API: GET /tasks/options/dropdown → categoryOptions',
          example: 'maintenance',
        },
        subcategory: {
          type: 'string',
          description:
            'More specific category (optional). Get list: GET /tasks/subcategories',
          example: 'HVAC',
        },
        name: {
          type: 'string',
          description: 'Task title/name',
          example: 'Emergency HVAC Repair - Unit 205',
        },
        engagement_status: {
          type: 'string',
          enum: ['confirmed', 'snoozed', 'avoided', 'unconfirmed'],
          description: 'Task engagement status (optional)',
          example: 'confirmed',
        },
        tags: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Tags for categorization (optional). Get existing tags: GET /tasks/tags',
          example: ['urgent', 'hvac', 'tenant-reported'],
        },
        notes: {
          type: 'string',
          description: 'Additional notes (optional)',
          example: 'Spoke with tenant. Issue started 3 days ago.',
        },
        files: {
          type: 'array',
          items: {
            type: 'string',
            format: 'binary',
          },
          description:
            '📎 Upload task attachments (photos, PDFs, etc.) - Max 10MB each, up to 5 files. Files are automatically uploaded to S3.',
        },
        requirements_template_id: {
          type: 'number',
          description:
            '📋 Attach a requirements template to this task (optional). Get available templates from GET /api/requirements-templates',
          example: 1,
        },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description: 'Task created successfully',
    type: TaskDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Bad request - Check required fields and data types',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - Admin role required' })
  @UseInterceptors(
    FilesInterceptor('files', 5, {
      limits: {
        fileSize: 10 * 1024 * 1024, // 10MB per file
      },
    }),
  )
  async createTask(
    @Body() createTaskDto: CreateTaskDto,
    @UploadedFiles() files: Express.Multer.File[],
    @GetUser() user: any,
  ): Promise<TaskDto> {
    return this.tasksService.createTask(
      createTaskDto,
      user?.email,
      files,
      user?.username,
    );
  }

  @Get()
  @ApiOperation({ summary: 'Get tasks with search and filtering' })
  @ApiResponse({
    status: 200,
    description: 'Tasks retrieved successfully',
    type: TasksResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async findTasks(
    @Query() findTasksDto: FindTasksDto,
    @GetUser() user: any,
  ): Promise<TasksResponseDto> {
    return this.tasksService.findTasks(findTasksDto, user);
  }

  @Get('options/dropdown')
  @ApiOperation({ summary: 'Get dropdown options for task creation form' })
  @ApiResponse({
    status: 200,
    description: 'Dropdown options retrieved successfully',
    type: TaskOptionsResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getDropdownOptions(): Promise<TaskOptionsResponseDto> {
    return this.tasksService.getDropdownOptions();
  }

  @Get('tasks-vector-search')
  @ApiOperation({
    summary: 'Vector search for similar tasks',
    description: 'Find similar tasks using AI-powered semantic search',
  })
  @ApiResponse({
    status: 200,
    description: 'Similar tasks found successfully',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        result: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'number' },
              task_id: { type: 'string' },
              name: { type: 'string' },
              description: { type: 'string' },
              score: { type: 'number' },
              link_id: { type: 'string' },
              task_parent: { type: 'string' },
              priority: { type: 'string' },
              status: { type: 'string' },
              category: { type: 'string' },
            },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: 'Bad request - query parameter required',
  })
  async tasksVectorSearch(
    @Query('query') query: string,
    @Query('count') count: number = 10,
  ): Promise<any> {
    if (!query || query.trim().length === 0) {
      throw new BadRequestException('Query parameter is required');
    }
    return this.tasksService.vectorSearchTasks(query.trim(), count);
  }

  @Get('search/reservations')
  @ApiOperation({
    summary:
      'Search active reservations by name, property ID, surname, phone, or email',
  })
  @ApiResponse({
    status: 200,
    description: 'Reservations found successfully',
    type: [Object],
  })
  @ApiResponse({
    status: 400,
    description: 'Bad request - search query required',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async searchReservations(
    @Query('q') searchQuery: string,
    @GetUser() user: any,
  ): Promise<any[]> {
    if (!searchQuery || searchQuery.trim().length === 0) {
      throw new BadRequestException('Search query is required');
    }
    return this.tasksService.searchReservations(searchQuery.trim());
  }

  // ===============================
  // SUBCATEGORY ENDPOINTS (moved before :id routes to avoid conflicts)
  // ===============================

  @Get('subcategories')
  @ApiOperation({ summary: 'Get all subcategories from tasks' })
  @ApiResponse({
    status: 200,
    description: 'Subcategories retrieved successfully',
    type: SubcategoriesListDto,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getAllSubcategories(): Promise<SubcategoriesListDto> {
    return this.tasksService.getAllSubcategories();
  }

  @Put('subcategories')
  @Roles(Role.Admin)
  @ApiOperation({ summary: 'Update subcategory name across all tasks' })
  @ApiResponse({
    status: 200,
    description: 'Subcategory updated successfully',
    schema: {
      type: 'object',
      properties: {
        updated: { type: 'number', description: 'Number of tasks updated' },
      },
    },
  })
  @ApiResponse({ status: 404, description: 'Subcategory not found' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - Admin role required' })
  async updateSubcategory(
    @Body() updateSubcategoryDto: UpdateSubcategoryDto,
    @GetUser() user: any,
  ): Promise<{ updated: number }> {
    return this.tasksService.updateSubcategory(updateSubcategoryDto);
  }

  @Delete('subcategories')
  @Roles(Role.Admin)
  @ApiOperation({ summary: 'Delete subcategory from all tasks' })
  @ApiResponse({
    status: 200,
    description: 'Subcategory deleted successfully',
    schema: {
      type: 'object',
      properties: {
        deleted: { type: 'number', description: 'Number of tasks updated' },
      },
    },
  })
  @ApiResponse({ status: 404, description: 'Subcategory not found' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - Admin role required' })
  async deleteSubcategory(
    @Body() deleteSubcategoryDto: DeleteSubcategoryDto,
    @GetUser() user: any,
  ): Promise<{ deleted: number }> {
    return this.tasksService.deleteSubcategory(deleteSubcategoryDto);
  }

  // ===============================
  // TAG ENDPOINTS (moved before :id routes to avoid conflicts)
  // ===============================

  @Get('tags')
  @ApiOperation({ summary: 'Get all tags from tasks' })
  @ApiResponse({
    status: 200,
    description: 'Tags retrieved successfully',
    type: TagsListDto,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getAllTags(): Promise<TagsListDto> {
    return this.tasksService.getAllTags();
  }

  @Put('tags')
  @Roles(Role.Admin)
  @ApiOperation({ summary: 'Update tag name across all tasks' })
  @ApiResponse({
    status: 200,
    description: 'Tag updated successfully',
    schema: {
      type: 'object',
      properties: {
        updated: { type: 'number', description: 'Number of tasks updated' },
      },
    },
  })
  @ApiResponse({ status: 404, description: 'Tag not found' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - Admin role required' })
  async updateTag(
    @Body() updateTagDto: UpdateTagDto,
    @GetUser() user: any,
  ): Promise<{ updated: number }> {
    return this.tasksService.updateTag(updateTagDto);
  }

  @Delete('tags')
  @Roles(Role.Admin)
  @ApiOperation({ summary: 'Delete tag from all tasks' })
  @ApiResponse({
    status: 200,
    description: 'Tag deleted successfully',
    schema: {
      type: 'object',
      properties: {
        deleted: { type: 'number', description: 'Number of tasks updated' },
      },
    },
  })
  @ApiResponse({ status: 404, description: 'Tag not found' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - Admin role required' })
  async deleteTag(
    @Body() deleteTagDto: DeleteTagDto,
    @GetUser() user: any,
  ): Promise<{ deleted: number }> {
    return this.tasksService.deleteTag(deleteTagDto);
  }

  // ===============================
  // STATIC TEMPLATE/VIEW/PAGE ROUTES (moved before :id routes to avoid conflicts)
  // ===============================

  @Post('templates')
  @Roles(Role.Admin)
  @ApiOperation({ summary: 'Create a new task template' })
  @ApiResponse({
    status: 201,
    description: 'Task template created successfully',
    type: TaskTemplateDto,
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - Admin role required' })
  async createTaskTemplate(
    @Body() createTaskTemplateDto: CreateTaskTemplateDto,
    @GetUser() user: any,
  ): Promise<TaskTemplateDto> {
    return this.tasksService.createTaskTemplate(createTaskTemplateDto);
  }

  @Get('templates')
  @ApiOperation({ summary: 'Get all task templates' })
  @ApiResponse({
    status: 200,
    description: 'Task templates retrieved successfully',
    type: TaskTemplatesResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getAllTaskTemplates(): Promise<TaskTemplatesResponseDto> {
    return this.tasksService.getAllTaskTemplates();
  }

  @Post('views')
  @Roles(Role.Admin)
  @ApiOperation({ summary: 'Create a new task view' })
  @ApiResponse({
    status: 201,
    description: 'Task view created successfully',
    type: TaskViewDto,
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - Admin role required' })
  async createTaskView(
    @Body() createTaskViewDto: CreateTaskViewDto,
    @GetUser() user: any,
  ): Promise<TaskViewDto> {
    return this.tasksService.createTaskView(createTaskViewDto);
  }

  @Get('views')
  @ApiOperation({ summary: 'Get all task views' })
  @ApiResponse({
    status: 200,
    description: 'Task views retrieved successfully',
    type: TaskViewsResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getAllTaskViews(): Promise<TaskViewsResponseDto> {
    return this.tasksService.getAllTaskViews();
  }

  @Post('pages')
  @Roles(Role.Admin)
  @ApiOperation({ summary: 'Create a new task page' })
  @ApiResponse({
    status: 201,
    description: 'Task page created successfully',
    type: TaskPageDto,
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - Admin role required' })
  async createTaskPage(
    @Body() createTaskPageDto: CreateTaskPageDto,
    @GetUser() user: any,
  ): Promise<TaskPageDto> {
    return this.tasksService.createTaskPage(createTaskPageDto);
  }

  @Get('pages')
  @ApiOperation({ summary: 'Get all task pages' })
  @ApiResponse({
    status: 200,
    description: 'Task pages retrieved successfully',
    type: TaskPagesResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getAllTaskPages(): Promise<TaskPagesResponseDto> {
    return this.tasksService.getAllTaskPages();
  }

  @Put(':id')
  @Roles(Role.Admin, Role.TaskUser)
  @ApiOperation({ summary: 'Update task by ID with optional file attachments' })
  @ApiConsumes('multipart/form-data')
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        task_id: { type: 'string' },
        link_id: { type: 'string' },
        task_parent: {
          type: 'string',
          enum: [
            'reservation',
            'multiunit',
            'building',
            'city',
            'internal_name',
          ],
        },
        assigned_user_id: { type: 'string' },
        priority: {
          type: 'string',
          enum: ['urgent', 'high', 'medium', 'low', 'watch'],
        },
        description: { type: 'string' },
        status: {
          type: 'string',
          enum: [
            'todo',
            'pending',
            'in_progress',
            'under_review',
            'completed',
            'done',
          ],
        },
        engagement_status: {
          type: 'string',
          enum: ['confirmed', 'snoozed', 'avoided', 'unconfirmed'],
        },
        due_date: { type: 'string' },
        start_date: { type: 'string' },
        category: {
          type: 'string',
          enum: [
            'housekeeping',
            'maintenance',
            'guest_satisfaction',
            'quick_alert',
            'general',
          ],
        },
        subcategory: { type: 'string' },
        name: { type: 'string' },
        snooze_date: { type: 'string' },
        auto_generated: { type: 'boolean' },
        order: { type: 'number' },
        tags: { type: 'array', items: { type: 'string' } },
        files: {
          type: 'array',
          items: {
            type: 'string',
            format: 'binary',
          },
          description:
            'Task attachment files (images, PDFs, etc. - max 10MB each, up to 5 files)',
        },
        existingAttachments: {
          type: 'string',
          description: 'JSON string of existing attachments to keep',
        },
        requirements_template_id: {
          type: 'number',
          description:
            '📋 Attach or update requirements template for this task (optional). Get available templates from GET /api/requirements-templates',
          example: 1,
        },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Task updated successfully',
    type: TaskDto,
  })
  @ApiResponse({ status: 404, description: 'Task not found' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 403,
    description: 'Forbidden - Admin or TaskUser role required',
  })
  @UseInterceptors(
    FilesInterceptor('files', 5, {
      limits: {
        fileSize: 10 * 1024 * 1024, // 10MB per file
      },
    }),
  )
  async updateTask(
    @Param('id') id: string,
    @Body() updateTaskDto: UpdateTaskDto,
    @UploadedFiles() files: Express.Multer.File[],
    @GetUser() user: any,
  ): Promise<TaskDto> {
    const parsedId = parseInt(id, 10);
    if (isNaN(parsedId)) {
      throw new BadRequestException('Invalid task ID provided');
    }
    return this.tasksService.updateTask(
      parsedId,
      updateTaskDto,
      user?.email,
      user,
      files,
      user?.username,
    );
  }

  @Patch(':id/void-autogenerated')
  @Roles(Role.Admin, Role.TaskUser)
  async voidAutogeneratedTask(
    @Param('id') id: string,
    @GetUser() user: any,
  ): Promise<TaskDto> {
    const parsedId = parseInt(id, 10);
    return this.tasksService.voidAutogeneratedTask(parsedId, user);
  }

  @Patch(':id/remove-autogenerated')
  @Roles(Role.Admin, Role.TaskUser)
  async removeAutogeneratedStatus(
    @Param('id') id: string,
    @GetUser() user: any,
  ): Promise<TaskDto> {
    const parsedId = parseInt(id, 10);
    return this.tasksService.removeAutogeneratedStatus(parsedId, user);
  }

  @Delete(':id')
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete task by ID' })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({ status: 204, description: 'Task deleted successfully' })
  @ApiResponse({ status: 404, description: 'Task not found' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - Admin role required' })
  async deleteTask(
    @Param('id') id: string,
    @GetUser() user: any,
  ): Promise<void> {
    const parsedId = parseInt(id, 10);
    if (isNaN(parsedId)) {
      throw new BadRequestException('Invalid task ID provided');
    }
    await this.tasksService.deleteTask(parsedId, user?.email);
  }

  @Get('by-link/:linkId')
  @ApiOperation({ summary: 'Get tasks by link ID' })
  @ApiParam({
    name: 'linkId',
    description:
      'Link ID (multiunit_id, building_name, city_name, reservation_id, or internal_name)',
  })
  @ApiResponse({
    status: 200,
    description: 'Tasks retrieved successfully',
    type: [TaskDto],
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getTasksByLinkId(@Param('linkId') linkId: string): Promise<TaskDto[]> {
    return this.tasksService.getTasksByLinkId(linkId);
  }

  @Get('reservation-page/:reservationId')
  @ApiOperation({
    summary: 'Get all tasks for reservation page (optimized)',
    description:
      'Returns tasks for both the reservation and its property, with date filtering applied server-side for optimal performance',
  })
  @ApiParam({
    name: 'reservationId',
    description: 'Reservation ID',
  })
  @ApiQuery({
    name: 'propertyInternalName',
    required: false,
    description: 'Property internal name to include property tasks',
  })
  @ApiQuery({
    name: 'checkinDate',
    required: false,
    description: 'Check-in date (ISO format) for filtering property tasks',
  })
  @ApiQuery({
    name: 'checkoutDate',
    required: false,
    description: 'Check-out date (ISO format) for filtering property tasks',
  })
  @ApiResponse({
    status: 200,
    description: 'Tasks retrieved successfully',
    type: [TaskDto],
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getReservationPageTasks(
    @Param('reservationId') reservationId: string,
    @Query('propertyInternalName') propertyInternalName?: string,
    @Query('checkinDate') checkinDate?: string,
    @Query('checkoutDate') checkoutDate?: string,
  ): Promise<TaskDto[]> {
    return this.tasksService.getReservationPageTasks(
      reservationId,
      propertyInternalName,
      checkinDate,
      checkoutDate,
    );
  }

  @Get('by-parent/:taskParent')
  @ApiOperation({ summary: 'Get tasks by parent type' })
  @ApiParam({
    name: 'taskParent',
    description:
      'Task parent type (reservation, multiunit, building, city, internal_name)',
  })
  @ApiResponse({
    status: 200,
    description: 'Tasks retrieved successfully',
    type: [TaskDto],
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getTasksByParent(
    @Param('taskParent') taskParent: string,
  ): Promise<TaskDto[]> {
    return this.tasksService.getTasksByParent(taskParent);
  }

  @Get('by-user/:userId')
  @ApiOperation({ summary: 'Get tasks assigned to a specific user' })
  @ApiParam({ name: 'userId', description: 'User ID' })
  @ApiResponse({
    status: 200,
    description: 'Tasks retrieved successfully',
    type: [TaskDto],
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getTasksByUser(@Param('userId') userId: string): Promise<TaskDto[]> {
    return this.tasksService.getTasksByUser(userId);
  }

  @Get('stats/overview')
  @ApiOperation({ summary: 'Get task statistics overview' })
  @ApiResponse({
    status: 200,
    description: 'Task statistics retrieved successfully',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getTaskStats(): Promise<any> {
    // This could be expanded to provide dashboard statistics
    const [totalTasks, urgentTasks, overdueTasks, completedTasks] =
      await Promise.all([
        this.tasksService
          .findTasks({ limit: 1 })
          .then((result) => result.total),
        this.tasksService
          .findTasks({ priority: TaskPriority.URGENT, limit: 1 })
          .then((result) => result.total),
        this.tasksService
          .findTasks({ date_status: 'overdue', limit: 1 })
          .then((result) => result.total),
        this.tasksService
          .findTasks({ status: TaskStatus.COMPLETED, limit: 1 })
          .then((result) => result.total),
      ]);

    return {
      totalTasks,
      urgentTasks,
      overdueTasks,
      completedTasks,
      completionRate:
        totalTasks > 0 ? ((completedTasks / totalTasks) * 100).toFixed(2) : 0,
    };
  }

  // Comment endpoints
  @Post(':id/comments')
  @Roles(Role.Admin, Role.TaskUser)
  @ApiOperation({
    summary: 'Add a comment to a task with optional file attachments',
  })
  @ApiConsumes('multipart/form-data')
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['content'],
      properties: {
        content: { type: 'string', description: 'Comment content' },
        parent_type: {
          type: 'string',
          enum: [
            'internal_name',
            'task',
            'general',
            'reservation',
            'city',
            'building',
            'zendesk_user',
          ],
        },
        link_id: { type: 'string' },
        comment_type: {
          type: 'string',
          enum: ['user', 'zendesk_internal', 'system'],
        },
        files: {
          type: 'array',
          items: {
            type: 'string',
            format: 'binary',
          },
          description:
            'Comment attachment files (images, PDFs, etc. - max 10MB each, up to 5 files)',
        },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description: 'Comment created successfully',
    type: CommentDto,
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Task not found' })
  @UseInterceptors(
    FilesInterceptor('files', 5, {
      limits: {
        fileSize: 10 * 1024 * 1024, // 10MB per file
      },
    }),
  )
  async createComment(
    @Param('id') taskId: string,
    @Body() createCommentDto: CreateCommentDto,
    @UploadedFiles() files: Express.Multer.File[],
    @GetUser() user: any,
  ): Promise<CommentDto> {
    const parsedTaskId = parseInt(taskId, 10);
    if (isNaN(parsedTaskId)) {
      throw new BadRequestException('Invalid task ID provided');
    }
    createCommentDto.task_id = parsedTaskId;
    return this.tasksService.createComment(createCommentDto, user, files);
  }

  @Get(':id/comments')
  @Roles(Role.Admin, Role.TaskUser)
  @ApiOperation({
    summary: 'Get comments for a task',
    description:
      'Get all comments for a specific task with optional tag filtering. Use tags parameter to filter by comma-separated tags (e.g., tags=urgent,follow-up).',
  })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiQuery({
    name: 'page',
    required: false,
    description: 'Page number',
    example: 1,
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Items per page',
    example: 50,
  })
  @ApiQuery({
    name: 'tags',
    required: false,
    description: 'Filter by tags (comma-separated)',
    example: 'urgent,follow-up',
  })
  @ApiResponse({
    status: 200,
    description: 'Comments retrieved successfully',
    type: CommentsResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Task not found' })
  async getTaskComments(
    @Param('id') taskId: string,
    @GetUser() user: any,
    @Query('page') page: number = 1,
    @Query('limit') limit: number = 50,
    @Query('tags') tags?: string,
  ): Promise<CommentsResponseDto> {
    const parsedTaskId = parseInt(taskId, 10);
    if (isNaN(parsedTaskId)) {
      throw new BadRequestException('Invalid task ID provided');
    }
    return this.tasksService.getTaskComments(
      parsedTaskId,
      user,
      page,
      limit,
      tags,
    );
  }

  @Put('comments/:commentId')
  @Roles(Role.Admin, Role.TaskUser)
  @ApiOperation({
    summary: 'Update a comment with optional file attachments and tags',
  })
  @ApiConsumes('multipart/form-data')
  @ApiParam({ name: 'commentId', description: 'Comment ID' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        content: { type: 'string', description: 'Comment content' },
        tags: {
          type: 'array',
          items: { type: 'string' },
          description: 'Tags for categorizing comments',
          example: ['payment', 'check-in'],
        },
        files: {
          type: 'array',
          items: {
            type: 'string',
            format: 'binary',
          },
          description:
            'Comment attachment files (images, PDFs, etc. - max 10MB each, up to 5 files)',
        },
        existingAttachments: {
          type: 'string',
          description: 'JSON string of existing attachments to keep',
        },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Comment updated successfully',
    type: CommentDto,
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Comment not found' })
  @UseInterceptors(
    FilesInterceptor('files', 5, {
      limits: {
        fileSize: 10 * 1024 * 1024, // 10MB per file
      },
    }),
  )
  async updateComment(
    @Param('commentId') commentId: string,
    @Body() updateCommentDto: UpdateCommentDto,
    @UploadedFiles() files: Express.Multer.File[],
    @GetUser() user: any,
  ): Promise<CommentDto> {
    const parsedCommentId = parseInt(commentId, 10);
    if (isNaN(parsedCommentId)) {
      throw new BadRequestException('Invalid comment ID provided');
    }
    return this.tasksService.updateComment(
      parsedCommentId,
      updateCommentDto,
      user,
      files,
    );
  }

  @Delete('comments/:commentId')
  @Roles(Role.Admin, Role.TaskUser)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a comment' })
  @ApiParam({ name: 'commentId', description: 'Comment ID' })
  @ApiResponse({ status: 204, description: 'Comment deleted successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Comment not found' })
  async deleteComment(
    @Param('commentId') commentId: string,
    @GetUser() user: any,
  ): Promise<void> {
    const parsedCommentId = parseInt(commentId, 10);
    if (isNaN(parsedCommentId)) {
      throw new BadRequestException('Invalid comment ID provided');
    }
    await this.tasksService.deleteComment(parsedCommentId, user);
  }

  // Unified comment system endpoints
  @Post('comments')
  @Roles(Role.Admin, Role.TaskUser)
  @ApiOperation({
    summary:
      'Create a comment for any parent type with optional file attachments',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['content'],
      properties: {
        content: { type: 'string', description: 'Comment content' },
        task_id: { type: 'number' },
        parent_type: {
          type: 'string',
          enum: [
            'internal_name',
            'task',
            'general',
            'reservation',
            'city',
            'building',
            'zendesk_user',
            'user',
          ],
        },
        link_id: { type: 'string' },
        comment_type: {
          type: 'string',
          enum: ['user', 'zendesk_internal', 'system'],
        },
        tags: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Tags for categorizing comments (e.g., ["payment", "check-in", "check-out"])',
          example: ['payment', 'check-in'],
        },
        files: {
          type: 'array',
          items: {
            type: 'string',
            format: 'binary',
          },
          description:
            'Comment attachment files (images, PDFs, etc. - max 10MB each, up to 5 files)',
        },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description: 'Comment created successfully',
    type: CommentDto,
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @UseInterceptors(
    FilesInterceptor('files', 5, {
      limits: {
        fileSize: 10 * 1024 * 1024, // 10MB per file
      },
    }),
  )
  async createUnifiedComment(
    @Body() createCommentDto: CreateCommentDto,
    @UploadedFiles() files: Express.Multer.File[],
    @GetUser() user: any,
  ): Promise<CommentDto> {
    console.log(
      '📥 Received createCommentDto:',
      JSON.stringify(createCommentDto, null, 2),
    );
    console.log(
      '📥 parent_type value:',
      createCommentDto.parent_type,
      'Type:',
      typeof createCommentDto.parent_type,
    );
    return this.tasksService.createComment(createCommentDto, user, files);
  }

  @Get('comments')
  @Roles(Role.Admin, Role.TaskUser)
  @ApiOperation({
    summary: 'Find comments by parent type and link_id',
    description:
      'Find comments with optional filtering by parent_type, link_id, comment_type, user_email, and tags. Tags can be comma-separated for multiple tag filtering (e.g., tags=payment,check-in).',
  })
  @ApiResponse({
    status: 200,
    description: 'Comments retrieved successfully',
    type: CommentsResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async findComments(
    @Query() findCommentsDto: FindCommentsDto,
    @GetUser() user: any,
  ): Promise<CommentsResponseDto> {
    return this.tasksService.findComments(findCommentsDto, user);
  }

  // ===============================
  // TASK TEMPLATE ENDPOINTS
  // ===============================

  @Get('templates/:id')
  @ApiOperation({ summary: 'Get task template by ID' })
  @ApiParam({ name: 'id', description: 'Task template ID' })
  @ApiResponse({
    status: 200,
    description: 'Task template retrieved successfully',
    type: TaskTemplateDto,
  })
  @ApiResponse({ status: 404, description: 'Task template not found' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getTaskTemplateById(@Param('id') id: string): Promise<TaskTemplateDto> {
    const parsedId = parseInt(id, 10);
    if (isNaN(parsedId)) {
      throw new BadRequestException('Invalid task template ID provided');
    }
    return this.tasksService.getTaskTemplateById(parsedId);
  }

  @Put('templates/:id')
  @Roles(Role.Admin)
  @ApiOperation({ summary: 'Update task template by ID' })
  @ApiParam({ name: 'id', description: 'Task template ID' })
  @ApiResponse({
    status: 200,
    description: 'Task template updated successfully',
    type: TaskTemplateDto,
  })
  @ApiResponse({ status: 404, description: 'Task template not found' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - Admin role required' })
  async updateTaskTemplate(
    @Param('id') id: string,
    @Body() updateTaskTemplateDto: UpdateTaskTemplateDto,
    @GetUser() user: any,
  ): Promise<TaskTemplateDto> {
    const parsedId = parseInt(id, 10);
    if (isNaN(parsedId)) {
      throw new BadRequestException('Invalid task template ID provided');
    }
    return this.tasksService.updateTaskTemplate(
      parsedId,
      updateTaskTemplateDto,
    );
  }

  @Delete('templates/:id')
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete task template by ID' })
  @ApiParam({ name: 'id', description: 'Task template ID' })
  @ApiResponse({
    status: 204,
    description: 'Task template deleted successfully',
  })
  @ApiResponse({ status: 404, description: 'Task template not found' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - Admin role required' })
  async deleteTaskTemplate(
    @Param('id') id: string,
    @GetUser() user: any,
  ): Promise<void> {
    const parsedId = parseInt(id, 10);
    if (isNaN(parsedId)) {
      throw new BadRequestException('Invalid task template ID provided');
    }
    await this.tasksService.deleteTaskTemplate(parsedId);
  }

  @Post('templates/:id/create-task')
  @Roles(Role.Admin, Role.TaskUser)
  @ApiOperation({ summary: 'Create a task from template' })
  @ApiParam({ name: 'id', description: 'Task template ID' })
  @ApiResponse({
    status: 201,
    description: 'Task created from template successfully',
    type: TaskDto,
  })
  @ApiResponse({ status: 404, description: 'Task template not found' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 403,
    description: 'Forbidden - Admin or TaskUser role required',
  })
  async createTaskFromTemplate(
    @Param('id') id: string,
    @Body() overrides: Partial<CreateTaskDto>,
    @GetUser() user: any,
  ): Promise<TaskDto> {
    const parsedId = parseInt(id, 10);
    if (isNaN(parsedId)) {
      throw new BadRequestException('Invalid task template ID provided');
    }
    return this.tasksService.createTaskFromTemplate(
      parsedId,
      overrides,
      user?.email,
      user?.username,
    );
  }

  // ===============================
  // TASK VIEW ENDPOINTS
  // ===============================

  @Get('views/:id')
  @ApiOperation({ summary: 'Get task view by ID' })
  @ApiParam({ name: 'id', description: 'Task view ID' })
  @ApiResponse({
    status: 200,
    description: 'Task view retrieved successfully',
    type: TaskViewDto,
  })
  @ApiResponse({ status: 404, description: 'Task view not found' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getTaskViewById(@Param('id') id: string): Promise<TaskViewDto> {
    const parsedId = parseInt(id, 10);
    if (isNaN(parsedId)) {
      throw new BadRequestException('Invalid task view ID provided');
    }
    return this.tasksService.getTaskViewById(parsedId);
  }

  @Put('views/:id')
  @Roles(Role.Admin)
  @ApiOperation({ summary: 'Update task view by ID' })
  @ApiParam({ name: 'id', description: 'Task view ID' })
  @ApiResponse({
    status: 200,
    description: 'Task view updated successfully',
    type: TaskViewDto,
  })
  @ApiResponse({ status: 404, description: 'Task view not found' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - Admin role required' })
  async updateTaskView(
    @Param('id') id: string,
    @Body() updateTaskViewDto: UpdateTaskViewDto,
    @GetUser() user: any,
  ): Promise<TaskViewDto> {
    const parsedId = parseInt(id, 10);
    if (isNaN(parsedId)) {
      throw new BadRequestException('Invalid task view ID provided');
    }
    return this.tasksService.updateTaskView(parsedId, updateTaskViewDto);
  }

  @Post('views/:id/save-as')
  @Roles(Role.Admin)
  @ApiOperation({
    summary: 'Save existing view as a new view',
    description:
      'Creates a new view based on an existing one. You can override filters, name, description, etc.',
  })
  @ApiParam({ name: 'id', description: 'Source task view ID to duplicate' })
  @ApiResponse({
    status: 201,
    description: 'New task view created successfully',
    type: TaskViewDto,
  })
  @ApiResponse({ status: 404, description: 'Source task view not found' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - Admin role required' })
  async saveAsTaskView(
    @Param('id') id: string,
    @Body() saveAsDto: SaveAsTaskViewDto,
    @GetUser() user: any,
  ): Promise<TaskViewDto> {
    const parsedId = parseInt(id, 10);
    if (isNaN(parsedId)) {
      throw new BadRequestException('Invalid task view ID provided');
    }
    return this.tasksService.saveAsTaskView(parsedId, saveAsDto);
  }

  @Delete('views/:id')
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete task view by ID' })
  @ApiParam({ name: 'id', description: 'Task view ID' })
  @ApiResponse({ status: 204, description: 'Task view deleted successfully' })
  @ApiResponse({ status: 404, description: 'Task view not found' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - Admin role required' })
  async deleteTaskView(
    @Param('id') id: string,
    @GetUser() user: any,
  ): Promise<void> {
    const parsedId = parseInt(id, 10);
    if (isNaN(parsedId)) {
      throw new BadRequestException('Invalid task view ID provided');
    }
    await this.tasksService.deleteTaskView(parsedId);
  }

  @Get('views/:id/tasks')
  @ApiOperation({ summary: 'Get tasks filtered by view' })
  @ApiParam({ name: 'id', description: 'Task view ID' })
  @ApiResponse({
    status: 200,
    description: 'Tasks retrieved successfully',
    type: TasksResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Task view not found' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getTasksByView(
    @Param('id') id: string,
    @Query() additionalFilters: FindTasksDto,
    @GetUser() user: any,
  ): Promise<TasksResponseDto> {
    const parsedId = parseInt(id, 10);
    if (isNaN(parsedId)) {
      throw new BadRequestException('Invalid task view ID provided');
    }
    return this.tasksService.getTasksByView(parsedId, additionalFilters);
  }

  // ===============================
  // TASK PAGE ENDPOINTS
  // ===============================

  @Get('pages/:id')
  @ApiOperation({ summary: 'Get task page by ID' })
  @ApiParam({ name: 'id', description: 'Task page ID' })
  @ApiResponse({
    status: 200,
    description: 'Task page retrieved successfully',
    type: TaskPageDto,
  })
  @ApiResponse({ status: 404, description: 'Task page not found' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getTaskPageById(
    @Param('id') id: string,
    @Query('include_views') includeViews?: string,
  ): Promise<TaskPageDto> {
    const parsedId = parseInt(id, 10);
    if (isNaN(parsedId)) {
      throw new BadRequestException('Invalid task page ID provided');
    }
    const shouldIncludeViews = includeViews === 'true';
    return this.tasksService.getTaskPageById(parsedId, shouldIncludeViews);
  }

  @Put('pages/:id')
  @Roles(Role.Admin)
  @ApiOperation({ summary: 'Update task page by ID' })
  @ApiParam({ name: 'id', description: 'Task page ID' })
  @ApiResponse({
    status: 200,
    description: 'Task page updated successfully',
    type: TaskPageDto,
  })
  @ApiResponse({ status: 404, description: 'Task page not found' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - Admin role required' })
  async updateTaskPage(
    @Param('id') id: string,
    @Body() updateTaskPageDto: UpdateTaskPageDto,
    @GetUser() user: any,
  ): Promise<TaskPageDto> {
    const parsedId = parseInt(id, 10);
    if (isNaN(parsedId)) {
      throw new BadRequestException('Invalid task page ID provided');
    }
    return this.tasksService.updateTaskPage(parsedId, updateTaskPageDto);
  }

  @Delete('pages/:id')
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete task page by ID' })
  @ApiParam({ name: 'id', description: 'Task page ID' })
  @ApiResponse({ status: 204, description: 'Task page deleted successfully' })
  @ApiResponse({ status: 404, description: 'Task page not found' })
  @ApiResponse({
    status: 400,
    description: 'Bad request - Page has associated views',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - Admin role required' })
  async deleteTaskPage(
    @Param('id') id: string,
    @GetUser() user: any,
  ): Promise<void> {
    const parsedId = parseInt(id, 10);
    if (isNaN(parsedId)) {
      throw new BadRequestException('Invalid task page ID provided');
    }
    await this.tasksService.deleteTaskPage(parsedId);
  }

  // ===============================
  // INDIVIDUAL TASK ENDPOINTS (Keep at end to avoid route conflicts)
  // ===============================

  @Get(':id')
  @ApiOperation({ summary: 'Get task by ID' })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({
    status: 200,
    description: 'Task retrieved successfully',
    type: TaskDto,
  })
  @ApiResponse({ status: 404, description: 'Task not found' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getTaskById(
    @Param('id') id: string,
    @GetUser() user: any,
  ): Promise<TaskDto> {
    const parsedId = parseInt(id, 10);
    if (isNaN(parsedId)) {
      throw new BadRequestException('Invalid task ID provided');
    }
    return this.tasksService.getTaskById(parsedId, user);
  }
}
