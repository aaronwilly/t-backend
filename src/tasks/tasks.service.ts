import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
  OnModuleInit,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User } from '../users/schemas/user.schema';
import { RequirementsTemplatesService } from '../requirements-templates/requirements-templates.service';
import { MobileNotificationsService } from '../mobile-notifications/mobile-notifications.service';
import { TaskNotificationService } from './services/task-notification.service';
import { CheckoutCleaningCompletionService } from './services/checkout-cleaning-completion.service';

import { CreateTaskDto, UpdateTaskDto, TaskDto } from './dto/task.dto';
import {
  CreateCommentDto,
  UpdateCommentDto,
  CommentDto,
  CommentsResponseDto,
  FindCommentsDto,
} from './dto/comment.dto';
import {
  FindTasksDto,
  TasksResponseDto,
  KanbanResponseDto,
  KanbanColumnDto,
} from './dto/find-tasks.dto';
import {
  TaskOptionsResponseDto,
  LinkIdOptionDto,
  TaskParentOptionDto,
  UserOptionDto,
  PriorityOptionDto,
  StatusOptionDto,
  CategoryOptionDto,
  TaskIdOptionDto,
  TagOptionDto,
  SubcategoryOptionDto,
} from './dto/options.dto';
import {
  UpdateSubcategoryDto,
  SubcategoryInfoDto,
  SubcategoriesListDto,
  DeleteSubcategoryDto,
} from './dto/subcategory-management.dto';
import {
  UpdateTagDto,
  TagInfoDto,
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
} from './dto/task-view.dto';
import {
  CreateTaskPageDto,
  UpdateTaskPageDto,
  TaskPageDto,
  TaskPagesResponseDto,
} from './dto/task-page.dto';
import {
  TaskParent,
  TaskPriority,
  TaskStatus,
  TaskCategory,
  DateStatus,
  EngagementStatus,
} from './entities/task.entity';
import { WebClient } from '@slack/web-api';
import { keys } from 'src/configs/keys';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { Cron, CronExpression } from '@nestjs/schedule';
import { S3UploadService } from './services/s3-upload.service';
import { UsersService } from '../users/users.service';

@Injectable()
export class TasksService {
  private slackClient: WebClient;
  private readonly logger = new Logger(TasksService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectModel(User.name, 'listings') private readonly userModel: Model<User>,
    private readonly httpService: HttpService,
    private readonly s3UploadService: S3UploadService,
    private readonly usersService: UsersService,
    @Inject(forwardRef(() => RequirementsTemplatesService))
    private readonly requirementsTemplatesService: RequirementsTemplatesService,
    private readonly mobileNotificationsService: MobileNotificationsService,
    @Inject(forwardRef(() => TaskNotificationService))
    private readonly taskNotificationService: TaskNotificationService,
    private readonly checkoutCleaningCompletionService: CheckoutCleaningCompletionService,
  ) {
    this.slackClient = new WebClient(keys.slackBotToken);
  }

  async createTask(
    createTaskDto: CreateTaskDto,
    userId?: string,
    files?: Express.Multer.File[],
    createdByUsername?: string,
  ): Promise<TaskDto> {
    const now = new Date();
    // Normalize "unlinked" tasks to Company/Hyatus
    if (!createTaskDto.task_parent) {
      createTaskDto.task_parent = TaskParent.COMPANY as any;
      createTaskDto.link_id = 'Hyatus';
    }
    if (createTaskDto.task_parent === (TaskParent.COMPANY as any)) {
      createTaskDto.link_id = 'Hyatus';
    } else if (!createTaskDto.link_id) {
      throw new BadRequestException(
        'link_id is required when task_parent is not company',
      );
    }

    const dueDate = new Date(createTaskDto.due_date);
    const startDate = new Date(createTaskDto.start_date);

    // Upload files to S3 if provided
    let attachments = null;
    if (files && files.length > 0) {
      try {
        const uploadedFiles = await this.s3UploadService.uploadMultipleFiles(
          files,
          'task-attachments',
          'task',
          'temp', // Will be updated after task is created
        );
        attachments = JSON.stringify(uploadedFiles);
      } catch (error) {
        this.logger.error(
          `Failed to upload task attachments: ${error.message}`,
        );
        throw new BadRequestException(
          `Failed to upload attachments: ${error.message}`,
        );
      }
    }

    const query = `
      INSERT INTO tasks (
        link_id, task_parent, assigned_user_id, priority, description,
        status, engagement_status, due_date, start_date, category, subcategory, name, tags, auto_generated, attachments, external_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    const values = [
      createTaskDto.link_id,
      createTaskDto.task_parent,
      createTaskDto.assigned_user_id,
      createTaskDto.priority,
      createTaskDto.description,
      'todo',
      createTaskDto.engagement_status || EngagementStatus.CONFIRMED,
      dueDate,
      startDate,
      createTaskDto.category,
      createTaskDto.subcategory || null,
      createTaskDto.name || null,
      JSON.stringify(this.normalizeTags(createTaskDto.tags)),
      createTaskDto.auto_generated || false,
      attachments,
      createTaskDto.task_id || null, // Save task_id to external_id
      now,
      now,
    ];

    try {
      const result = await this.dataSource.query(query, values);
      const newTask = await this.getTaskById(result.insertId);

      // Attach requirements template if provided
      if (createTaskDto.requirements_template_id) {
        try {
          await this.requirementsTemplatesService.attachTemplateToTask(
            newTask.id,
            {
              requirements_template_id: createTaskDto.requirements_template_id,
            },
          );
          this.logger.log(
            `Attached requirements template ${createTaskDto.requirements_template_id} to task ${newTask.id}`,
          );
        } catch (error) {
          this.logger.error(
            `Failed to attach requirements template: ${error.message}`,
          );
          // Don't fail task creation if template attachment fails
          // Just log the error and continue
        }
      }

      // Log task creation
      await this.createTaskLog(
        newTask.id.toString(),
        'task_created',
        {
          task: newTask,
          action: 'created',
          user_id: userId,
          timestamp: now.toISOString(),
        },
        userId,
      );

      // Send all notifications (Slack DM, Push, Channel for guest tags)
      try {
        await this.taskNotificationService.sendTaskNotifications(
          newTask.id,
          'created',
          undefined,
          createdByUsername,
        );
      } catch (error) {
        this.logger.error(
          `Failed to send notifications for task ${newTask.id}: ${error.message}`,
        );
        // Don't fail task creation if notification fails
      }

      // Update task embeddings
      await this.updateTaskEmbeddings(newTask.id);

      return newTask;
    } catch (error) {
      // If task creation fails, delete uploaded files
      if (attachments) {
        try {
          const uploadedFiles = JSON.parse(attachments);
          await this.s3UploadService.deleteMultipleFiles(
            uploadedFiles.map((f) => f.url),
          );
        } catch (deleteError) {
          this.logger.error(
            `Failed to cleanup uploaded files: ${deleteError.message}`,
          );
        }
      }
      throw new BadRequestException('Failed to create task: ' + error.message);
    }
  }

  async findTasks(
    findTasksDto: FindTasksDto,
    user?: any,
  ): Promise<TasksResponseDto> {
    const {
      search,
      link_id,
      task_parent,
      assigned_user_id,
      priority,
      status,
      engagement_status,
      autogenerated,
      category,
      due_date,
      start_date,
      due_before,
      due_after,
      due_date_from,
      due_date_to,
      start_before,
      start_after,
      start_date_from,
      start_date_to,
      date_status,
      tags,
      exclude_done,
      multiunit_id,
      building_id,
      city_id,
      kanban_view,
      page = 1,
      limit = 10,
      sort_by = 'created_at',
      sort_order = 'DESC',
      task_id,
    } = findTasksDto;

    // Handle Kanban board view
    if (kanban_view === 'true') {
      return this.findTasksKanban(findTasksDto);
    }

    const whereConditions: string[] = [];
    const queryParams: any[] = [];

    // Handle auto_generated filtering
    if (autogenerated) {
      whereConditions.push('auto_generated = ?');
      queryParams.push(autogenerated === 'true' ? 1 : 0);
    }

    if (search) {
      // Include name field in search and handle pending/todo equivalence
      let searchCondition =
        '(description LIKE ? OR link_id LIKE ? OR name LIKE ? OR subcategory LIKE ?)';
      const searchParams = [
        `%${search}%`,
        `%${search}%`,
        `%${search}%`,
        `%${search}%`,
      ];

      // If searching for 'todo', also include 'pending' status
      if (search.toLowerCase().includes('todo')) {
        searchCondition += ' OR (status = ? OR status = ?)';
        searchParams.push('todo', 'pending');
      }

      whereConditions.push(searchCondition);
      queryParams.push(...searchParams);
    }

    // Smart location filters
    if (multiunit_id) {
      // Include: reservation tasks + internal_name tasks for this multiunit
      const multiunitConditions = [
        '(task_parent = ? AND link_id = ?)', // Direct multiunit tasks
        '(task_parent = ? AND link_id IN (SELECT reservation_id FROM reservations WHERE multiunit_id = ?))', // Reservation tasks
        '(task_parent = ? AND link_id IN (SELECT internal_name FROM apartment_attributes WHERE multiunit_id = ?))', // Internal name tasks
      ];
      whereConditions.push(`(${multiunitConditions.join(' OR ')})`);
      queryParams.push(
        'multiunit',
        multiunit_id,
        'reservation',
        multiunit_id,
        'internal_name',
        multiunit_id,
      );
    }

    if (building_id) {
      // Include: building tasks + reservation tasks + multiunit tasks + property tasks in this building
      const buildingConditions = [
        '(task_parent = ? AND link_id = ?)', // Direct building tasks
        '(task_parent = ? AND link_id IN (SELECT reservation_id FROM reservations WHERE multiunit_id IN (SELECT multiunit_id FROM multiunit_attributes WHERE multi_building = ?)))', // Reservation tasks
        '(task_parent = ? AND link_id IN (SELECT multiunit_id FROM multiunit_attributes WHERE multi_building = ?))', // Multiunit tasks
        '(task_parent = ? AND link_id IN (SELECT internal_name FROM apartment_attributes WHERE multiunit_id IN (SELECT multiunit_id FROM multiunit_attributes WHERE multi_building = ?)))', // Property tasks
      ];
      whereConditions.push(`(${buildingConditions.join(' OR ')})`);
      queryParams.push(
        'building',
        building_id,
        'reservation',
        building_id,
        'multiunit',
        building_id,
        'internal_name',
        building_id,
      );
    }

    if (city_id) {
      // Include: city tasks + building tasks + multiunit tasks + reservation tasks + property tasks in this city
      const cityConditions = [
        '(task_parent = ? AND link_id = ?)', // Direct city tasks
        '(task_parent = ? AND link_id IN (SELECT building_name FROM buildings WHERE city = ?))', // Building tasks
        '(task_parent = ? AND link_id IN (SELECT multiunit_id FROM multiunit_attributes WHERE city = ?))', // Multiunit tasks
        '(task_parent = ? AND link_id IN (SELECT reservation_id FROM reservations WHERE multiunit_id IN (SELECT multiunit_id FROM multiunit_attributes WHERE city = ?)))', // Reservation tasks
        '(task_parent = ? AND link_id IN (SELECT internal_name FROM apartment_attributes WHERE multiunit_id IN (SELECT multiunit_id FROM multiunit_attributes WHERE city = ?)))', // Property tasks
      ];
      whereConditions.push(`(${cityConditions.join(' OR ')})`);
      queryParams.push(
        'city',
        city_id,
        'building',
        city_id,
        'multiunit',
        city_id,
        'reservation',
        city_id,
        'internal_name',
        city_id,
      );
    }

    if (link_id) {
      whereConditions.push('link_id = ?');
      queryParams.push(link_id);
    }

    if (task_parent) {
      whereConditions.push('task_parent = ?');
      queryParams.push(task_parent);
    }

    if (assigned_user_id) {
      if (assigned_user_id === 'unassigned') {
        whereConditions.push('assigned_user_id IS NULL');
      } else {
        whereConditions.push('assigned_user_id = ?');
        queryParams.push(assigned_user_id);
      }
    }

    if (priority) {
      whereConditions.push('priority = ?');
      queryParams.push(priority);
    }

    if (task_id) {
      whereConditions.push('external_id = ?');
      queryParams.push(task_id);
    }
    if (status) {
      // Handle multiple status values (comma-separated string or array)
      const statusArray = Array.isArray(status)
        ? status
        : status.split(',').map((s) => s.trim());

      // Map 'completed' to 'done' for consistency
      const normalizedStatuses = statusArray.map((s) =>
        s === 'completed' ? 'done' : s,
      );

      if (normalizedStatuses.length === 1) {
        // Single status - keep existing logic
        const singleStatus = normalizedStatuses[0];
        if (singleStatus === 'todo') {
          whereConditions.push('(status = ? OR status = ?)');
          queryParams.push('todo', 'pending');
        } else {
          whereConditions.push('status = ?');
          queryParams.push(singleStatus);
        }
      } else {
        // Multiple statuses - use IN clause
        const statusPlaceholders = normalizedStatuses.map(() => '?').join(', ');
        whereConditions.push(`status IN (${statusPlaceholders})`);
        queryParams.push(...normalizedStatuses);
      }
    }

    // Handle exclude_done parameter (used with search)
    if (exclude_done === 'true' || (!status && !exclude_done)) {
      // Exclude done tasks by default unless explicitly included in status filter
      const statusArray = status
        ? Array.isArray(status)
          ? status
          : status.split(',').map((s) => s.trim())
        : [];
      const includesDone = statusArray.some(
        (s) => s === 'done' || s === 'completed',
      );

      if (!includesDone) {
        whereConditions.push('status != ?');
        queryParams.push('done');
      }
    }

    // Handle engagement status filtering - supports single value or array
    if (engagement_status) {
      if (Array.isArray(engagement_status)) {
        const placeholders = engagement_status.map(() => '?').join(', ');
        whereConditions.push(`engagement_status IN (${placeholders})`);
        queryParams.push(...engagement_status);
      } else {
        whereConditions.push('engagement_status = ?');
        queryParams.push(engagement_status);
      }
    }

    // Handle category filtering - supports single value or array
    if (category) {
      if (Array.isArray(category)) {
        const placeholders = category.map(() => '?').join(', ');
        whereConditions.push(`category IN (${placeholders})`);
        queryParams.push(...category);
      } else {
        whereConditions.push('category = ?');
        queryParams.push(category);
      }
    }

    // Handle subcategory filtering - supports single value or array
    if ((findTasksDto as any).subcategory) {
      const subcategory = (findTasksDto as any).subcategory;
      if (Array.isArray(subcategory)) {
        const placeholders = subcategory.map(() => '?').join(', ');
        whereConditions.push(`subcategory IN (${placeholders})`);
        queryParams.push(...subcategory);
      } else {
        whereConditions.push('subcategory = ?');
        queryParams.push(subcategory);
      }
    }

    // Handle tags filtering
    if (tags) {
      const tagsArray = Array.isArray(tags)
        ? tags
        : tags.split(',').map((tag) => tag.trim());
      if (tagsArray.length > 0) {
        const tagConditions = tagsArray
          .map(() => 'JSON_CONTAINS(tags, JSON_QUOTE(?))')
          .join(' OR ');
        whereConditions.push(`(${tagConditions})`);
        queryParams.push(...tagsArray);
      }
    }

    // Role-based filtering for TaskUser
    if (user && user.role === 'task_user') {
      whereConditions.push('assigned_user_id = ?');
      queryParams.push(user.id);
    }

    if (due_date) {
      whereConditions.push('DATE(due_date) = ?');
      queryParams.push(due_date);
    }

    if (start_date) {
      whereConditions.push('DATE(start_date) = ?');
      queryParams.push(start_date);
    }

    if (due_before) {
      whereConditions.push('DATE(due_date) < ?');
      queryParams.push(due_before);
    }

    if (due_after) {
      whereConditions.push('DATE(due_date) > ?');
      queryParams.push(due_after);
    }

    if (due_date_from) {
      whereConditions.push('DATE(due_date) >= ?');
      queryParams.push(due_date_from);
    }

    if (due_date_to) {
      whereConditions.push('DATE(due_date) <= ?');
      queryParams.push(due_date_to);
    }

    if (start_before) {
      whereConditions.push('DATE(start_date) < ?');
      queryParams.push(start_before);
    }

    if (start_after) {
      whereConditions.push('DATE(start_date) > ?');
      queryParams.push(start_after);
    }

    if (start_date_from) {
      whereConditions.push('DATE(start_date) >= ?');
      queryParams.push(start_date_from);
    }

    if (start_date_to) {
      whereConditions.push('DATE(start_date) <= ?');
      queryParams.push(start_date_to);
    }

    // Date status filtering
    if (date_status) {
      const now = new Date();
      const today = now.toISOString().split('T')[0];

      switch (date_status) {
        case 'past_due':
          whereConditions.push('DATE(due_date) < ? AND status != ?');
          queryParams.push(today, TaskStatus.DONE);
          break;
        case 'ready_to_start':
          whereConditions.push('DATE(start_date) >= ? AND DATE(due_date) <= ?');
          queryParams.push(today, today);
          break;
        case 'before_start':
          whereConditions.push('DATE(start_date) < ?');
          queryParams.push(today);
          break;
      }
    }

    // Add filter for hide_if_not_active tasks
    // Hide task if: hide_if_not_active=1 AND task_parent='reservation' AND (reservation doesn't exist OR reservation_status != 'active')
    whereConditions.push(
      `(
        hide_if_not_active = 0 
        OR task_parent != 'reservation'
        OR (
          task_parent = 'reservation' 
          AND EXISTS (
            SELECT 1 FROM reservations 
            WHERE reservations.reservation_id = tasks.link_id 
            AND reservations.reservation_status = 'active'
          )
        )
      )`,
    );

    const whereClause =
      whereConditions.length > 0
        ? `WHERE ${whereConditions.join(' AND ')}`
        : '';
    // Get total count
    const countQuery = `SELECT COUNT(*) as total FROM tasks ${whereClause}`;
    const countResult = await this.dataSource.query(countQuery, queryParams);
    const total = countResult[0].total;

    // Note: grouped data removed as frontend manages grouping

    // Apply pagination at SQL level
    const offset = (page - 1) * limit;

    // Handle due_date sorting to put NULL values last
    let orderByClause = `ORDER BY ${sort_by} ${sort_order}`;
    if (sort_by === 'due_date') {
      // For due_date, always put NULL values last regardless of ASC/DESC
      if (sort_order === 'ASC') {
        orderByClause =
          'ORDER BY CASE WHEN due_date IS NULL THEN 1 ELSE 0 END, due_date ASC';
      } else {
        orderByClause =
          'ORDER BY CASE WHEN due_date IS NULL THEN 1 ELSE 0 END, due_date DESC';
      }
    }

    const tasksQuery = `
      SELECT *
      FROM tasks
      ${whereClause}
      ${orderByClause}
      LIMIT ${limit} OFFSET ${offset}
    `;
    const pageTasksResult = await this.dataSource.query(
      tasksQuery,
      queryParams,
    );

    // groupedByStatus removed per request
    const totalPages = Math.ceil(total / limit);
    const response: TasksResponseDto = {
      tasks: pageTasksResult.map((task) => this.mapTaskToDto(task)),
      total,
      page,
      limit,
      totalPages,
      hasNext: page < totalPages,
      hasPrev: page > 1,
    };

    return response;
  }

  async findTasksUniversalSearch(
    findTasksDto: FindTasksDto,
    user?: any,
  ): Promise<TasksResponseDto> {
    const {
      search,
      link_id,
      task_parent,
      assigned_user_id,
      priority,
      status,
      engagement_status,
      autogenerated,
      category,
      due_date,
      start_date,
      due_before,
      due_after,
      due_date_from,
      due_date_to,
      start_before,
      start_after,
      start_date_from,
      start_date_to,
      date_status,
      tags,
      exclude_done,
      multiunit_id,
      building_id,
      city_id,
      vector_search,
      kanban_view,
      kanban_sort_by = 'created_at',
      kanban_sort_order = 'ASC',
      page = 1,
      limit = 10,
      sort_by = 'created_at',
      sort_order = 'DESC',
      task_id,
    } = findTasksDto;

    // Handle Kanban board view
    if (kanban_view === 'true') {
      return this.findTasksKanban(findTasksDto);
    }

    const whereConditions: string[] = [];
    const queryParams: any[] = [];

    // Handle auto_generated filtering
    if (autogenerated) {
      whereConditions.push('auto_generated = ?');
      queryParams.push(autogenerated === 'true' ? 1 : 0);
    }

    if (search) {
      // Include name field in search and handle pending/todo equivalence
      let searchCondition =
        '(description LIKE ? OR link_id LIKE ? OR name LIKE ? OR subcategory LIKE ?)';
      const searchParams = [
        `%${search}%`,
        `%${search}%`,
        `%${search}%`,
        `%${search}%`,
      ];

      // If searching for 'todo', also include 'pending' status
      if (search.toLowerCase().includes('todo')) {
        searchCondition += ' OR (status = ? OR status = ?)';
        searchParams.push('todo', 'pending');
      }

      whereConditions.push(searchCondition);
      queryParams.push(...searchParams);
    }

    // Smart location filters
    if (multiunit_id) {
      // Include: reservation tasks + internal_name tasks for this multiunit
      const multiunitConditions = [
        '(task_parent = ? AND link_id = ?)', // Direct multiunit tasks
        '(task_parent = ? AND link_id IN (SELECT reservation_id FROM reservations WHERE multiunit_id = ?))', // Reservation tasks
        '(task_parent = ? AND link_id IN (SELECT internal_name FROM apartment_attributes WHERE multiunit_id = ?))', // Internal name tasks
      ];
      whereConditions.push(`(${multiunitConditions.join(' OR ')})`);
      queryParams.push(
        'multiunit',
        multiunit_id,
        'reservation',
        multiunit_id,
        'internal_name',
        multiunit_id,
      );
    }

    if (building_id) {
      // Include: building tasks + reservation tasks + multiunit tasks + property tasks in this building
      const buildingConditions = [
        '(task_parent = ? AND link_id = ?)', // Direct building tasks
        '(task_parent = ? AND link_id IN (SELECT reservation_id FROM reservations WHERE multiunit_id IN (SELECT multiunit_id FROM multiunit_attributes WHERE multi_building = ?)))', // Reservation tasks
        '(task_parent = ? AND link_id IN (SELECT multiunit_id FROM multiunit_attributes WHERE multi_building = ?))', // Multiunit tasks
        '(task_parent = ? AND link_id IN (SELECT internal_name FROM apartment_attributes WHERE multiunit_id IN (SELECT multiunit_id FROM multiunit_attributes WHERE multi_building = ?)))', // Property tasks
      ];
      whereConditions.push(`(${buildingConditions.join(' OR ')})`);
      queryParams.push(
        'building',
        building_id,
        'reservation',
        building_id,
        'multiunit',
        building_id,
        'internal_name',
        building_id,
      );
    }

    if (city_id) {
      // Include: city tasks + building tasks + multiunit tasks + reservation tasks + property tasks in this city
      const cityConditions = [
        '(task_parent = ? AND link_id = ?)', // Direct city tasks
        '(task_parent = ? AND link_id IN (SELECT building_name FROM buildings WHERE city = ?))', // Building tasks
        '(task_parent = ? AND link_id IN (SELECT multiunit_id FROM multiunit_attributes WHERE city = ?))', // Multiunit tasks
        '(task_parent = ? AND link_id IN (SELECT reservation_id FROM reservations WHERE multiunit_id IN (SELECT multiunit_id FROM multiunit_attributes WHERE city = ?)))', // Reservation tasks
        '(task_parent = ? AND link_id IN (SELECT internal_name FROM apartment_attributes WHERE multiunit_id IN (SELECT multiunit_id FROM multiunit_attributes WHERE city = ?)))', // Property tasks
      ];
      whereConditions.push(`(${cityConditions.join(' OR ')})`);
      queryParams.push(
        'city',
        city_id,
        'building',
        city_id,
        'multiunit',
        city_id,
        'reservation',
        city_id,
        'internal_name',
        city_id,
      );
    }

    if (link_id) {
      whereConditions.push('link_id = ?');
      queryParams.push(link_id);
    }

    if (task_parent) {
      whereConditions.push('task_parent = ?');
      queryParams.push(task_parent);
    }

    if (assigned_user_id) {
      if (assigned_user_id === 'unassigned') {
        whereConditions.push('assigned_user_id IS NULL');
      } else {
        whereConditions.push('assigned_user_id = ?');
        queryParams.push(assigned_user_id);
      }
    }

    if (priority) {
      whereConditions.push('priority = ?');
      queryParams.push(priority);
    }

    if (task_id) {
      whereConditions.push('ID = ?');
      queryParams.push(task_id);
    }

    if (status) {
      // Handle multiple status values (comma-separated string or array)
      const statusArray = Array.isArray(status)
        ? status
        : status.split(',').map((s) => s.trim());

      // Map 'completed' to 'done' for consistency
      const normalizedStatuses = statusArray.map((s) =>
        s === 'completed' ? 'done' : s,
      );

      if (normalizedStatuses.length === 1) {
        // Single status - keep existing logic
        const singleStatus = normalizedStatuses[0];
        if (singleStatus === 'todo') {
          whereConditions.push('(status = ? OR status = ?)');
          queryParams.push('todo', 'pending');
        } else {
          whereConditions.push('status = ?');
          queryParams.push(singleStatus);
        }
      } else {
        // Multiple statuses - use IN clause
        const statusPlaceholders = normalizedStatuses.map(() => '?').join(', ');
        whereConditions.push(`status IN (${statusPlaceholders})`);
        queryParams.push(...normalizedStatuses);
      }
    }

    // Handle exclude_done parameter (used with search)
    if (exclude_done === 'true' || (!status && !exclude_done)) {
      // Exclude done tasks by default unless explicitly included in status filter
      const statusArray = status
        ? Array.isArray(status)
          ? status
          : status.split(',').map((s) => s.trim())
        : [];
      const includesDone = statusArray.some(
        (s) => s === 'done' || s === 'completed',
      );

      if (!includesDone) {
        whereConditions.push('status != ?');
        queryParams.push('done');
      }
    }

    // Handle engagement status filtering - supports single value or array
    if (engagement_status) {
      if (Array.isArray(engagement_status)) {
        const placeholders = engagement_status.map(() => '?').join(', ');
        whereConditions.push(`engagement_status IN (${placeholders})`);
        queryParams.push(...engagement_status);
      } else {
        whereConditions.push('engagement_status = ?');
        queryParams.push(engagement_status);
      }
    }

    // Handle category filtering - supports single value or array
    if (category) {
      if (Array.isArray(category)) {
        const placeholders = category.map(() => '?').join(', ');
        whereConditions.push(`category IN (${placeholders})`);
        queryParams.push(...category);
      } else {
        whereConditions.push('category = ?');
        queryParams.push(category);
      }
    }

    // Handle subcategory filtering - supports single value or array
    if ((findTasksDto as any).subcategory) {
      const subcategory = (findTasksDto as any).subcategory;
      if (Array.isArray(subcategory)) {
        const placeholders = subcategory.map(() => '?').join(', ');
        whereConditions.push(`subcategory IN (${placeholders})`);
        queryParams.push(...subcategory);
      } else {
        whereConditions.push('subcategory = ?');
        queryParams.push(subcategory);
      }
    }

    // Handle tags filtering
    if (tags) {
      const tagsArray = Array.isArray(tags)
        ? tags
        : tags.split(',').map((tag) => tag.trim());
      if (tagsArray.length > 0) {
        const tagConditions = tagsArray
          .map(() => 'JSON_CONTAINS(tags, JSON_QUOTE(?))')
          .join(' OR ');
        whereConditions.push(`(${tagConditions})`);
        queryParams.push(...tagsArray);
      }
    }

    // Role-based filtering for TaskUser
    if (user && user.role === 'task_user') {
      whereConditions.push('assigned_user_id = ?');
      queryParams.push(user.id);
    }

    if (due_date) {
      whereConditions.push('DATE(due_date) = ?');
      queryParams.push(due_date);
    }

    if (start_date) {
      whereConditions.push('DATE(start_date) = ?');
      queryParams.push(start_date);
    }

    if (due_before) {
      whereConditions.push('DATE(due_date) < ?');
      queryParams.push(due_before);
    }

    if (due_after) {
      whereConditions.push('DATE(due_date) > ?');
      queryParams.push(due_after);
    }

    if (due_date_from) {
      whereConditions.push('DATE(due_date) >= ?');
      queryParams.push(due_date_from);
    }

    if (due_date_to) {
      whereConditions.push('DATE(due_date) <= ?');
      queryParams.push(due_date_to);
    }

    if (start_before) {
      whereConditions.push('DATE(start_date) < ?');
      queryParams.push(start_before);
    }

    if (start_after) {
      whereConditions.push('DATE(start_date) > ?');
      queryParams.push(start_after);
    }

    if (start_date_from) {
      whereConditions.push('DATE(start_date) >= ?');
      queryParams.push(start_date_from);
    }

    if (start_date_to) {
      whereConditions.push('DATE(start_date) <= ?');
      queryParams.push(start_date_to);
    }

    // Date status filtering
    if (date_status) {
      const now = new Date();
      const today = now.toISOString().split('T')[0];

      switch (date_status) {
        case 'overdue':
          whereConditions.push('DATE(due_date) < ? AND status != ?');
          queryParams.push(today, TaskStatus.DONE);
          break;
        case 'ready':
          whereConditions.push('DATE(start_date) <= ? AND DATE(due_date) >= ?');
          queryParams.push(today, today);
          break;
        case 'upcoming':
          whereConditions.push('DATE(start_date) > ?');
          queryParams.push(today);
          break;
      }
    }

    // Add filter for hide_if_not_active tasks
    // Hide task if: hide_if_not_active=1 AND task_parent='reservation' AND (reservation doesn't exist OR reservation_status != 'active')
    whereConditions.push(
      `(
        hide_if_not_active = 0 
        OR task_parent != 'reservation'
        OR (
          task_parent = 'reservation' 
          AND EXISTS (
            SELECT 1 FROM reservations 
            WHERE reservations.reservation_id = tasks.link_id 
            AND reservations.reservation_status = 'active'
          )
        )
      )`,
    );

    const whereClause =
      whereConditions.length > 0
        ? `WHERE ${whereConditions.join(' AND ')}`
        : '';

    // Get total count
    const countQuery = `SELECT COUNT(*) as total FROM tasks ${whereClause}`;
    const countResult = await this.dataSource.query(countQuery, queryParams);
    const total = countResult[0].total;

    // Note: grouped data removed as frontend manages grouping

    // Apply pagination at SQL level
    const offset = (page - 1) * limit;

    // Handle due_date sorting to put NULL values last
    let orderByClause = `ORDER BY ${sort_by} ${sort_order}`;
    if (sort_by === 'due_date') {
      // For due_date, always put NULL values last regardless of ASC/DESC
      if (sort_order === 'ASC') {
        orderByClause =
          'ORDER BY CASE WHEN due_date IS NULL THEN 1 ELSE 0 END, due_date ASC';
      } else {
        orderByClause =
          'ORDER BY CASE WHEN due_date IS NULL THEN 1 ELSE 0 END, due_date DESC';
      }
    }

    const tasksQuery = `
      SELECT *
      FROM tasks
      ${whereClause}
      ${orderByClause}
      LIMIT ${limit} OFFSET ${offset}
    `;
    const pageTasksResult = await this.dataSource.query(
      tasksQuery,
      queryParams,
    );

    // groupedByStatus removed per request
    const totalPages = Math.ceil(total / limit);
    const response: TasksResponseDto = {
      tasks: pageTasksResult.map((task) => this.mapTaskToDto(task)),
      total,
      page,
      limit,
      totalPages,
      hasNext: page < totalPages,
      hasPrev: page > 1,
    };

    return response;
  }

  async getTaskById(id: number | string, user?: any): Promise<TaskDto> {
    let query = 'SELECT * FROM tasks WHERE ID = ?';
    let queryParams = [id];

    // Role-based filtering for TaskUser
    if (user && user.role === 'task_user') {
      query = 'SELECT * FROM tasks WHERE ID = ? AND assigned_user_id = ?';
      queryParams = [id, user.id];
    }

    const result = await this.dataSource.query(query, queryParams);

    if (!result || result.length === 0) {
      throw new NotFoundException(
        `Task with ID ${id} not found or access denied`,
      );
    }

    const task = result[0];

    // Populate assigned_user_name from MongoDB if assigned
    if (task.assigned_user_id) {
      try {
        const assignedUser = await this.userModel
          .findById(task.assigned_user_id)
          .exec();
        if (assignedUser) {
          task.assigned_user_name =
            `${assignedUser.username || ''} (${assignedUser.email || ''})`.trim();
        }
      } catch (error) {
        this.logger.warn(
          `Failed to fetch user ${task.assigned_user_id}: ${error.message}`,
        );
      }
    }

    return this.mapTaskToDto(task);
  }

  async findTasksKanban(findTasksDto: FindTasksDto): Promise<TasksResponseDto> {
    const {
      search,
      link_id,
      task_parent,
      assigned_user_id,
      priority,
      engagement_status,
      category,
      due_date,
      start_date,
      due_before,
      due_after,
      due_date_from,
      due_date_to,
      start_before,
      start_after,
      start_date_from,
      start_date_to,
      date_status,
      tags,
      exclude_done,
      multiunit_id,
      building_id,
      city_id,
      vector_search,
      kanban_sort_by = 'created_at',
      kanban_sort_order = 'ASC',
      page = 1,
      limit = 10,
    } = findTasksDto;

    const whereConditions: string[] = [];
    const queryParams: any[] = [];

    // Handle vector search (same as in findTasks)
    let vectorSearchTaskIds: number[] = [];
    if (vector_search) {
      try {
        // Use the vectorSearchTasks method which calls the correct endpoint
        const vectorResult = await this.vectorSearchTasks(vector_search, 100);

        if (
          vectorResult.success &&
          vectorResult.result &&
          vectorResult.result.length > 0
        ) {
          vectorSearchTaskIds = vectorResult.result.map((task: any) => task.id);
          const placeholders = vectorSearchTaskIds.map(() => '?').join(', ');
          whereConditions.push(`id IN (${placeholders})`);
          queryParams.push(...vectorSearchTaskIds);
        } else {
          return {
            tasks: [],
            total: 0,
            page,
            limit,
            totalPages: 0,
            hasNext: false,
            hasPrev: false,
          };
        }
      } catch (error) {
        this.logger.warn(`Vector search failed in Kanban: ${error.message}`);
      }
    }

    // Build WHERE conditions (same as in findTasks)
    if (search && !vector_search) {
      // Include name field in search and handle pending/todo equivalence
      let searchCondition =
        '(description LIKE ? OR link_id LIKE ? OR name LIKE ? OR subcategory LIKE ?)';
      const searchParams = [
        `%${search}%`,
        `%${search}%`,
        `%${search}%`,
        `%${search}%`,
      ];

      // If searching for 'todo', also include 'pending' status
      if (search.toLowerCase().includes('todo')) {
        searchCondition += ' OR (status = ? OR status = ?)';
        searchParams.push('todo', 'pending');
      }

      whereConditions.push(searchCondition);
      queryParams.push(...searchParams);
    }

    // Smart location filters (same as in findTasks)
    if (multiunit_id) {
      const multiunitConditions = [
        '(task_parent = ? AND link_id = ?)',
        '(task_parent = ? AND link_id IN (SELECT reservation_id FROM reservations WHERE multiunit_id = ?))',
        '(task_parent = ? AND link_id IN (SELECT internal_name FROM apartment_attributes WHERE multiunit_id = ?))',
      ];
      whereConditions.push(`(${multiunitConditions.join(' OR ')})`);
      queryParams.push(
        'multiunit',
        multiunit_id,
        'reservation',
        multiunit_id,
        'internal_name',
        multiunit_id,
      );
    }

    if (building_id) {
      const buildingConditions = [
        '(task_parent = ? AND link_id = ?)',
        '(task_parent = ? AND link_id IN (SELECT reservation_id FROM reservations WHERE multiunit_id IN (SELECT multiunit_id FROM multiunit_attributes WHERE multi_building = ?)))',
        '(task_parent = ? AND link_id IN (SELECT multiunit_id FROM multiunit_attributes WHERE multi_building = ?))',
        '(task_parent = ? AND link_id IN (SELECT internal_name FROM apartment_attributes WHERE multiunit_id IN (SELECT multiunit_id FROM multiunit_attributes WHERE multi_building = ?)))',
      ];
      whereConditions.push(`(${buildingConditions.join(' OR ')})`);
      queryParams.push(
        'building',
        building_id,
        'reservation',
        building_id,
        'multiunit',
        building_id,
        'internal_name',
        building_id,
      );
    }

    if (city_id) {
      const cityConditions = [
        '(task_parent = ? AND link_id = ?)',
        '(task_parent = ? AND link_id IN (SELECT building_name FROM buildings WHERE city = ?))',
        '(task_parent = ? AND link_id IN (SELECT multiunit_id FROM multiunit_attributes WHERE city = ?))',
        '(task_parent = ? AND link_id IN (SELECT reservation_id FROM reservations WHERE multiunit_id IN (SELECT multiunit_id FROM multiunit_attributes WHERE city = ?)))',
        '(task_parent = ? AND link_id IN (SELECT internal_name FROM apartment_attributes WHERE multiunit_id IN (SELECT multiunit_id FROM multiunit_attributes WHERE city = ?)))',
      ];
      whereConditions.push(`(${cityConditions.join(' OR ')})`);
      queryParams.push(
        'city',
        city_id,
        'building',
        city_id,
        'multiunit',
        city_id,
        'reservation',
        city_id,
        'internal_name',
        city_id,
      );
    }

    if (link_id) {
      whereConditions.push('link_id = ?');
      queryParams.push(link_id);
    }

    if (task_parent) {
      whereConditions.push('task_parent = ?');
      queryParams.push(task_parent);
    }

    if (assigned_user_id) {
      if (assigned_user_id === 'unassigned') {
        whereConditions.push('assigned_user_id IS NULL');
      } else {
        whereConditions.push('assigned_user_id = ?');
        queryParams.push(assigned_user_id);
      }
    }

    if (priority) {
      whereConditions.push('priority = ?');
      queryParams.push(priority);
    }

    // Handle engagement status filtering
    if (engagement_status) {
      whereConditions.push('engagement_status = ?');
      queryParams.push(engagement_status);
    }

    if (category) {
      whereConditions.push('category = ?');
      queryParams.push(category);
    }

    // Handle tags filtering
    if (tags) {
      const tagsArray = Array.isArray(tags)
        ? tags
        : tags.split(',').map((tag) => tag.trim());
      if (tagsArray.length > 0) {
        const tagConditions = tagsArray
          .map(() => 'JSON_CONTAINS(tags, JSON_QUOTE(?))')
          .join(' OR ');
        whereConditions.push(`(${tagConditions})`);
        queryParams.push(...tagsArray);
      }
    }

    if (due_date) {
      whereConditions.push('DATE(due_date) = DATE(?)');
      queryParams.push(due_date);
    }

    if (start_date) {
      whereConditions.push('DATE(start_date) = DATE(?)');
      queryParams.push(start_date);
    }

    if (due_before) {
      whereConditions.push('DATE(due_date) <= DATE(?)');
      queryParams.push(due_before);
    }

    if (due_after) {
      whereConditions.push('DATE(due_date) >= DATE(?)');
      queryParams.push(due_after);
    }

    if (start_before) {
      whereConditions.push('DATE(start_date) <= DATE(?)');
      queryParams.push(start_before);
    }

    if (start_after) {
      whereConditions.push('DATE(start_date) >= DATE(?)');
      queryParams.push(start_after);
    }

    if (due_date_from) {
      whereConditions.push('DATE(due_date) >= ?');
      queryParams.push(due_date_from);
    }

    if (due_date_to) {
      whereConditions.push('DATE(due_date) <= ?');
      queryParams.push(due_date_to);
    }

    if (start_date_from) {
      whereConditions.push('DATE(start_date) >= ?');
      queryParams.push(start_date_from);
    }

    if (start_date_to) {
      whereConditions.push('DATE(start_date) <= ?');
      queryParams.push(start_date_to);
    }

    if (date_status) {
      const now = new Date();
      const today = now.toISOString().split('T')[0];

      if (date_status === 'overdue') {
        whereConditions.push('DATE(due_date) < DATE(?)');
        queryParams.push(today);
      } else if (date_status === 'ready') {
        whereConditions.push(
          'DATE(start_date) <= DATE(?) AND DATE(due_date) >= DATE(?)',
        );
        queryParams.push(today, today);
      } else if (date_status === 'upcoming') {
        whereConditions.push('DATE(start_date) > DATE(?)');
        queryParams.push(today);
      }
    }

    // Add filter for hide_if_not_active tasks
    // Hide task if: hide_if_not_active=1 AND task_parent='reservation' AND (reservation doesn't exist OR reservation_status != 'active')
    whereConditions.push(
      `(
        hide_if_not_active = 0 
        OR task_parent != 'reservation'
        OR (
          task_parent = 'reservation' 
          AND EXISTS (
            SELECT 1 FROM reservations 
            WHERE reservations.reservation_id = tasks.link_id 
            AND reservations.reservation_status = 'active'
          )
        )
      )`,
    );

    // Get total count
    let countQuery = 'SELECT COUNT(*) as count FROM tasks';
    if (whereConditions.length > 0) {
      countQuery += ' WHERE ' + whereConditions.join(' AND ');
    }
    const countResult = await this.dataSource.query(countQuery, queryParams);
    const total = countResult[0].count;

    // Get status options for column definitions
    const statusOptions = await this.getStatusOptions();

    // Create a response with columns for each status
    const kanbanResponse: KanbanResponseDto = {
      columns: statusOptions.map((status) => ({
        status: status.value,
        label: status.label,
        color: status.color,
        tasks: [],
        count: 0,
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      hasNext: page < Math.ceil(total / limit),
      hasPrev: page > 1,
    };

    // Calculate offset
    const offset = (page - 1) * limit;

    // Get tasks for each status column
    for (const column of kanbanResponse.columns) {
      const statusWhereConditions = [...whereConditions];
      const statusQueryParams = [...queryParams];

      // Handle pending status as todo for Kanban view
      if (column.status === 'todo') {
        statusWhereConditions.push('(status = ? OR status = ?)');
        statusQueryParams.push('todo', 'pending');
      } else {
        statusWhereConditions.push('status = ?');
        statusQueryParams.push(column.status);
      }

      let query = 'SELECT * FROM tasks';
      if (statusWhereConditions.length > 0) {
        query += ' WHERE ' + statusWhereConditions.join(' AND ');
      }

      // Add sorting for within-column tasks - prioritize order field, then fallback to sort_by
      // Handle due_date sorting to put NULL values last
      if (kanban_sort_by === 'due_date') {
        if (kanban_sort_order === 'ASC') {
          query += ` ORDER BY \`order\` ASC, CASE WHEN due_date IS NULL THEN 1 ELSE 0 END, due_date ASC`;
        } else {
          query += ` ORDER BY \`order\` ASC, CASE WHEN due_date IS NULL THEN 1 ELSE 0 END, due_date DESC`;
        }
      } else {
        query += ` ORDER BY \`order\` ASC, ${kanban_sort_by} ${kanban_sort_order}`;
      }

      // Add pagination
      query += ` LIMIT ${limit} OFFSET ${offset}`;

      const result = await this.dataSource.query(query, statusQueryParams);
      column.tasks = result.map((task) => this.mapTaskToDto(task));
      column.count = column.tasks.length;
    }

    // Convert to standard response format for compatibility
    const standardResponse: TasksResponseDto = {
      tasks: kanbanResponse.columns.flatMap((column) => column.tasks),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      hasNext: page < Math.ceil(total / limit),
      hasPrev: page > 1,
    };

    // Add Kanban data to the response
    (standardResponse as any).kanban = kanbanResponse;

    return standardResponse;
  }

  async updateTask(
    id: number,
    updateTaskDto: UpdateTaskDto,
    userId?: string,
    user?: any,
    files?: Express.Multer.File[],
    updatedByUsername?: string,
  ): Promise<TaskDto> {
    const existingTask = await this.getTaskById(id, user);

    // Normalize Company tasks to always use Hyatus link_id
    if (updateTaskDto.task_parent === (TaskParent.COMPANY as any)) {
      updateTaskDto.link_id = 'Hyatus';
    }

    // Role-based restrictions for TaskUser
    if (user && user.role === 'task_user') {
      // TaskUser can only update their own tasks
      if (existingTask.assigned_user_id !== user.id) {
        throw new BadRequestException(
          'You can only update tasks assigned to you',
        );
      }

      // TaskUser cannot reassign tasks (remove assigned_user_id from updateTaskDto)
      if (
        updateTaskDto.assigned_user_id &&
        updateTaskDto.assigned_user_id !== existingTask.assigned_user_id
      ) {
        throw new BadRequestException('Task users cannot reassign tasks');
      }
    }

    // Check requirements before allowing task completion (if requirements service is available)
    if (updateTaskDto.status === 'completed') {
      try {
        // Try to dynamically get the requirements service
        const { RequirementsTemplatesService } = await import(
          '../requirements-templates/requirements-templates.service'
        );
        // This is a simple approach - in a real app you'd use proper DI
        // For now, we'll skip the requirements check to avoid circular dependencies
        // TODO: Implement proper requirements checking once circular dependency is resolved
      } catch (error) {
        // Requirements service not available, allow completion
        this.logger.debug(
          'Requirements service not available, skipping requirements check',
        );
      }
    }

    // Handle file uploads
    let newAttachments = [];
    if (files && files.length > 0) {
      try {
        const uploadedFiles = await this.s3UploadService.uploadMultipleFiles(
          files,
          'task-attachments',
          'task',
          id,
        );
        newAttachments = uploadedFiles;
      } catch (error) {
        this.logger.error(
          `Failed to upload task attachments: ${error.message}`,
        );
        throw new BadRequestException(
          `Failed to upload attachments: ${error.message}`,
        );
      }
    }

    const updateFields: string[] = [];
    const updateValues: any[] = [];
    const changes: any = {};

    // Fields that should not be stored in database
    const excludedFields = [
      'attachments',
      'existingAttachments',
      'files',
      'requirements_template_id',
    ];

    Object.keys(updateTaskDto).forEach((key) => {
      if (updateTaskDto[key] !== undefined && !excludedFields.includes(key)) {
        const oldValue = existingTask[key];
        let newValue = updateTaskDto[key];

        if (
          key === 'due_date' ||
          key === 'start_date' ||
          key === 'snooze_date'
        ) {
          // For snooze_date, update the snoozed_date column in database
          const dbFieldName = key === 'snooze_date' ? 'snoozed_date' : key;
          updateFields.push(`\`${dbFieldName}\` = ?`);
          newValue = new Date(updateTaskDto[key]);
          updateValues.push(newValue);
        } else if (key === 'task_id') {
          // Map task_id from DTO to external_id in database
          updateFields.push(`\`external_id\` = ?`);
          updateValues.push(updateTaskDto[key]);
        } else if (key === 'tags') {
          // Handle tags as JSON array
          updateFields.push(`\`${key}\` = ?`);
          updateValues.push(
            JSON.stringify(this.normalizeTags(updateTaskDto[key])),
          );
        } else {
          updateFields.push(`\`${key}\` = ?`);
          updateValues.push(updateTaskDto[key]);
        }

        // Track changes for logging
        if (oldValue !== newValue) {
          changes[key] = { from: oldValue, to: newValue };
        }
      }
    });

    // Handle attachments update
    if (newAttachments.length > 0 || updateTaskDto.attachments !== undefined) {
      // Merge existing attachments with new ones
      const existingAttachments = existingTask.attachments || [];
      const finalAttachments = [...existingAttachments, ...newAttachments];

      updateFields.push('`attachments` = ?');
      updateValues.push(JSON.stringify(finalAttachments));
      changes['attachments'] = {
        from: existingAttachments,
        to: finalAttachments,
      };
    }

    // Handle snooze functionality
    if (updateTaskDto.status === 'snoozed' && updateTaskDto.snooze_date) {
      // Set engagement_status to snoozed when task is snoozed
      if (!updateFields.some((field) => field.includes('engagement_status'))) {
        updateFields.push('`engagement_status` = ?');
        updateValues.push('snoozed');
        changes['engagement_status'] = {
          from: existingTask.engagement_status,
          to: 'snoozed',
        };
      }
    }

    if (updateFields.length === 0) {
      return existingTask;
    }

    const now = new Date();
    updateFields.push('`updated_at` = ?');
    updateValues.push(now);
    updateValues.push(id);

    const query = `UPDATE tasks SET ${updateFields.join(', ')} WHERE id = ?`;

    try {
      await this.dataSource.query(query, updateValues);
      const updatedTask = await this.getTaskById(id);

      // Handle requirements template attachment/update if provided
      if (updateTaskDto.requirements_template_id) {
        try {
          // Check if task already has a requirements template
          const existingRequirements =
            await this.requirementsTemplatesService.getTaskRequirements(id);

          if (existingRequirements) {
            // Task already has a template - detach old one and attach new one
            await this.requirementsTemplatesService.detachTemplateFromTask(id);
            this.logger.log(
              `Detached old requirements template from task ${id}`,
            );
          }

          // Attach the new template
          await this.requirementsTemplatesService.attachTemplateToTask(id, {
            requirements_template_id: updateTaskDto.requirements_template_id,
          });
          this.logger.log(
            `Attached requirements template ${updateTaskDto.requirements_template_id} to task ${id}`,
          );
        } catch (error) {
          // If getTaskRequirements throws a 404, it means no template is attached yet
          if (error.status === 404) {
            try {
              await this.requirementsTemplatesService.attachTemplateToTask(id, {
                requirements_template_id:
                  updateTaskDto.requirements_template_id,
              });
              this.logger.log(
                `Attached requirements template ${updateTaskDto.requirements_template_id} to task ${id}`,
              );
            } catch (attachError) {
              this.logger.error(
                `Failed to attach requirements template: ${attachError.message}`,
              );
            }
          } else {
            this.logger.error(
              `Failed to update requirements template: ${error.message}`,
            );
          }
        }
      }

      // Determine log type based on changes
      let logType = 'task_updated';
      if (changes.status) {
        logType = 'status_changed';
      } else if (changes.priority) {
        logType = 'priority_changed';
      } else if (changes.assigned_user_id) {
        logType = 'assignment_changed';
      }

      // Log task update
      await this.createTaskLog(
        id.toString(),
        logType,
        {
          task: updatedTask,
          changes,
          action: 'updated',
          user_id: userId,
          timestamp: now.toISOString(),
        },
        userId,
      );

      // Send all notifications (Slack DM, Push, Channel for guest tags)
      try {
        // Determine action type based on changes
        const action = changes.assigned_user_id ? 'reassigned' : 'updated';
        await this.taskNotificationService.sendTaskNotifications(
          updatedTask.id,
          action,
          'update',
          updatedByUsername,
        );
      } catch (error) {
        this.logger.error(`Failed to send push notification: ${error.message}`);
        // Don't fail task update if notification fails
      }

      // Update task embeddings
      await this.updateTaskEmbeddings(updatedTask.id);

      // Handle checkout cleaning completion workflow
      if (
        (updatedTask.status === 'completed' || updatedTask.status === 'done') &&
        updatedTask.tags &&
        Array.isArray(updatedTask.tags) &&
        updatedTask.tags.includes('checkout-cleaning')
      ) {
        this.logger.log(
          `🧹 Triggering checkout cleaning completion workflow for task ${updatedTask.id}`,
        );
        // Run workflow asynchronously to not block the response
        this.checkoutCleaningCompletionService
          .handleCheckoutCleaningCompletion(updatedTask.id)
          .catch((error) => {
            this.logger.error(
              `Checkout cleaning workflow failed for task ${updatedTask.id}: ${error.message}`,
            );
          });
      }

      return updatedTask;
    } catch (error) {
      throw new BadRequestException('Failed to update task: ' + error.message);
    }
  }

  async deleteTask(id: number, userId?: string): Promise<void> {
    // Get task data before deletion for logging
    const taskToDelete = await this.getTaskById(id);

    const query = 'DELETE FROM tasks WHERE id = ?';

    try {
      const result = await this.dataSource.query(query, [id]);
      if (result.affectedRows === 0) {
        throw new NotFoundException('Task not found');
      }

      // Log task deletion
      await this.createTaskLog(
        id.toString(),
        'task_deleted',
        {
          task: taskToDelete,
          action: 'deleted',
          user_id: userId,
          timestamp: new Date().toISOString(),
        },
        userId,
      );

      // Update task embeddings (this will handle the deletion in the embeddings system)
      await this.updateTaskEmbeddings(id);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new BadRequestException('Failed to delete task: ' + error.message);
    }
  }

  async getTasksByLinkId(linkId: string): Promise<TaskDto[]> {
    const query = `
      SELECT * FROM tasks 
      WHERE link_id = ? 
      AND (
        hide_if_not_active = 0 
        OR task_parent != 'reservation'
        OR (
          task_parent = 'reservation' 
          AND EXISTS (
            SELECT 1 FROM reservations 
            WHERE reservations.reservation_id = tasks.link_id 
            AND reservations.reservation_status = 'active'
          )
        )
      )
      ORDER BY created_at DESC
    `;
    const result = await this.dataSource.query(query, [linkId]);

    // Populate assigned_user_name from MongoDB for all tasks
    await this.populateUserNames(result);

    return result.map((task) => this.mapTaskToDto(task));
  }

  /**
   * Optimized query for reservation page - gets both reservation and property tasks in one query
   * Replaces the inefficient approach of fetching all internal_name tasks and filtering client-side
   */
  async getReservationPageTasks(
    reservationId: string,
    propertyInternalName?: string,
    checkinDate?: string,
    checkoutDate?: string,
  ): Promise<TaskDto[]> {
    const params: any[] = [];
    const queries: string[] = [];

    // Query 1: Get reservation tasks
    queries.push(`
      SELECT t.* 
      FROM tasks t
      LEFT JOIN reservations r 
        ON t.task_parent = 'reservation' 
        AND r.reservation_id = t.link_id 
        AND r.reservation_status = 'active'
      WHERE t.link_id = ?
        AND (
          t.hide_if_not_active = 0 
          OR t.task_parent != 'reservation'
          OR r.reservation_id IS NOT NULL
        )
    `);
    params.push(reservationId);

    // Query 2: Get property tasks (if property info provided)
    if (propertyInternalName) {
      let propertyQuery = `
        SELECT t.* 
        FROM tasks t
        LEFT JOIN reservations r 
          ON t.task_parent = 'reservation' 
          AND r.reservation_id = t.link_id 
          AND r.reservation_status = 'active'
        WHERE t.task_parent = 'internal_name'
          AND UPPER(t.link_id) = UPPER(?)
          AND (
            t.hide_if_not_active = 0 
            OR t.task_parent != 'reservation'
            OR r.reservation_id IS NOT NULL
          )
      `;

      // Add date filtering if both dates provided
      if (checkinDate && checkoutDate) {
        propertyQuery += `
          AND t.due_date IS NOT NULL
          AND DATE(t.due_date) >= DATE(?)
          AND DATE(t.due_date) <= DATE(?)
        `;
        params.push(propertyInternalName, checkinDate, checkoutDate);
      } else {
        params.push(propertyInternalName);
      }

      queries.push(propertyQuery);
    }

    // Combine queries with UNION and remove duplicates using DISTINCT on ID
    const fullQuery = `
      SELECT DISTINCT * FROM (
        ${queries.join(' UNION ALL ')}
      ) AS combined_tasks
      ORDER BY created_at DESC
    `;

    const result = await this.dataSource.query(fullQuery, params);
    return result.map((task) => this.mapTaskToDto(task));
  }

  async getTasksByParent(taskParent: string): Promise<TaskDto[]> {
    // Optimized query using LEFT JOIN instead of correlated subquery
    const query = `
      SELECT tasks.* 
      FROM tasks 
      LEFT JOIN reservations 
        ON tasks.task_parent = 'reservation' 
        AND reservations.reservation_id = tasks.link_id 
        AND reservations.reservation_status = 'active'
      WHERE tasks.task_parent = ? 
        AND (
          tasks.hide_if_not_active = 0 
          OR tasks.task_parent != 'reservation'
          OR reservations.reservation_id IS NOT NULL
        )
      ORDER BY tasks.created_at DESC
    `;
    const result = await this.dataSource.query(query, [taskParent]);
    return result.map((task) => this.mapTaskToDto(task));
  }

  async getTasksByUser(userId: string): Promise<TaskDto[]> {
    // Optimized query using LEFT JOIN instead of correlated subquery
    const query = `
      SELECT tasks.* 
      FROM tasks 
      LEFT JOIN reservations 
        ON tasks.task_parent = 'reservation' 
        AND reservations.reservation_id = tasks.link_id 
        AND reservations.reservation_status = 'active'
      WHERE tasks.assigned_user_id = ? 
        AND (
          tasks.hide_if_not_active = 0 
          OR tasks.task_parent != 'reservation'
          OR reservations.reservation_id IS NOT NULL
        )
      ORDER BY tasks.created_at DESC
    `;
    const result = await this.dataSource.query(query, [userId]);
    return result.map((task) => this.mapTaskToDto(task));
  }

  async vectorSearchTasks(query: string, count: number = 10): Promise<any> {
    try {
      // Call the embeddings API endpoint for vector search
      const embeddingsUrl = 'https://fast.gptpricing.com';
      const response = await firstValueFrom(
        this.httpService.get(
          `${embeddingsUrl}/tasks/tasks-vector-search?query=${encodeURIComponent(query)}&count=${count}`,
          {
            timeout: 60000, // 60 second timeout
          },
        ),
      );

      if (
        response.data &&
        response.data.result &&
        response.data.result.length > 0
      ) {
        const taskIds = response.data.result.map((task: any) => task.task_id);
        // Fetch full task details from database
        const placeholders = taskIds.map(() => '?').join(', ');
        const tasksQuery = `
          SELECT * FROM tasks 
          WHERE ID IN (${placeholders})
          AND (
            hide_if_not_active = 0 
            OR task_parent != 'reservation'
            OR (
              task_parent = 'reservation' 
              AND EXISTS (
                SELECT 1 FROM reservations 
                WHERE reservations.reservation_id = tasks.link_id 
                AND reservations.reservation_status = 'active'
              )
            )
          )
        `;
        const tasks = await this.dataSource.query(tasksQuery, taskIds);

        // Map tasks to response format with scores
        const tasksMap = new Map(tasks.map((task: any) => [task.ID, task]));
        const result = taskIds
          .map((id, index) => {
            const task: any = tasksMap.get(id);
            if (!task) return null;

            return {
              id: task.ID,
              task_id: task.ID,
              name: task.name || task.description?.substring(0, 100),
              description: task.description,
              link_id: task.link_id,
              task_parent: task.task_parent,
              priority: task.priority,
              status: task.status,
              category: task.category,
              score: task.score,
              subcategory: task.subcategory,
              due_date: task.due_date,
              start_date: task.start_date,
              assigned_user_id: task.assigned_user_id,
              created_at: task.created_at,
              updated_at: task.updated_at,
            };
          })
          .filter((task) => task !== null);

        return {
          success: true,
          result: result,
        };
      } else {
        // No results from vector search
        return {
          success: true,
          result: [],
        };
      }
    } catch (error) {
      this.logger.error(`Vector search failed: ${error.message}`);
      // Fallback to simple text search
      const searchQuery = `
        SELECT * FROM tasks 
        WHERE (name LIKE ? OR description LIKE ?) 
        AND status != 'done'
        ORDER BY created_at DESC 
        LIMIT ?
      `;
      const searchTerm = `%${query}%`;
      const tasks = await this.dataSource.query(searchQuery, [
        searchTerm,
        searchTerm,
        count,
      ]);

      const result = tasks.map((task) => ({
        id: task.id,
        task_id: task.task_id || task?.id?.toString(),
        name: task.name || task.description?.substring(0, 100),
        description: task.description,
        score: 0.5, // Default score for text search
        link_id: task.link_id,
        task_parent: task.task_parent,
        priority: task.priority,
        status: task.status,
        category: task.category,
        subcategory: task.subcategory,
        due_date: task.due_date,
        start_date: task.start_date,
        assigned_user_id: task.assigned_user_id,
        created_at: task.created_at,
        updated_at: task.updated_at,
      }));

      return {
        success: true,
        result: result,
      };
    }
  }

  async getDropdownOptions(): Promise<TaskOptionsResponseDto> {
    const [
      linkIdOptions,
      taskParentOptions,
      userOptions,
      priorityOptions,
      statusOptions,
      categoryOptions,
    ] = await Promise.all([
      this.getLinkIdOptions(),
      this.getTaskParentOptions(),
      this.getUserOptions(),
      this.getPriorityOptions(),
      this.getStatusOptions(),
      this.getCategoryOptions(),
    ]);

    const subcategoryOptions = await this.getSubcategoryOptionsUpdated();
    const tagOptions = await this.getTagOptions();

    return {
      linkIdOptions,
      taskParentOptions,
      userOptions,
      priorityOptions,
      statusOptions,
      categoryOptions,
      subcategoryOptions,
      tagOptions,
    } as TaskOptionsResponseDto;
  }

  private async createTaskLog(
    taskId: string,
    logType: string,
    data: any,
    userId?: string,
  ): Promise<void> {
    const query = `
      INSERT INTO logs (key_type, \`key\`, log_type, data, date)
      VALUES (?, ?, ?, ?, ?)
    `;

    const logData = {
      ...data,
      user_id: userId || 'system',
    };

    const values = [
      'tasks',
      taskId,
      logType,
      JSON.stringify(logData),
      new Date(),
    ];

    try {
      await this.dataSource.query(query, values);
    } catch (error) {
      console.error('Failed to create task log:', error);
      // Don't throw error to avoid breaking the main task operation
    }
  }

  private async getLinkIdOptions(): Promise<LinkIdOptionDto[]> {
    try {
      const linkIdOptions: LinkIdOptionDto[] = [];
      const seenValues = new Set<string>();

      // Company option (unlinked tasks)
      linkIdOptions.push({
        value: 'Hyatus',
        label: 'Hyatus (Company)',
        type: 'company',
        context: 'Company-wide tasks',
      });
      seenValues.add('Hyatus');

      // Get multiunit options
      const multiunitQuery = `
        SELECT DISTINCT
          aa.multiunit_id,
          aa.internal_name,
          aa.building,
          ma.city,
          ma.listing_name,
          b.building_name,
          b.*
        FROM apartment_attributes aa
        INNER JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
        LEFT JOIN buildings b ON b.building_name = ma.multi_building
        WHERE aa.show_admin_portal = 1 
        AND ma.multi_show_admin_portal = 1
        ORDER BY ma.city, aa.building, aa.internal_name
      `;
      const multiunitResults = await this.dataSource.query(multiunitQuery);

      multiunitResults.forEach((row) => {
        // Add multiunit_id option
        if (row.multiunit_id && !seenValues.has(row.multiunit_id)) {
          linkIdOptions.push({
            value: row.multiunit_id,
            label: `[${row.multiunit_id}] ${row.listing_name || row.multiunit_id} - ${row.building} (${row.city || 'N/A'})`,
            type: 'multiunit',
            context: `${row.city} - ${row.building}`,
          });
          seenValues.add(row.multiunit_id);
        }

        // Add building option
        if (row.building && !seenValues.has(row.building)) {
          linkIdOptions.push({
            value: row.building,
            label: `${row.building} (Building)`,
            type: 'building',
            context: `${row.city}`,
          });
          seenValues.add(row.building);
        }

        // Add internal_name option
        if (row.internal_name && !seenValues.has(row.internal_name)) {
          linkIdOptions.push({
            value: row.internal_name,
            label: `${row.internal_name} (Property)`,
            type: 'internal_name',
            context: `${row.city} - ${row.building}`,
          });
          seenValues.add(row.internal_name);
        }

        // Add city option
        if (row.city && !seenValues.has(row.city)) {
          linkIdOptions.push({
            value: row.city,
            label: `${row.city} (City)`,
            type: 'city',
            context: `City-wide tasks`,
          });
          seenValues.add(row.city);
        }
      });

      // Get active reservations
      const reservationQuery = `
        SELECT DISTINCT
          r.reservation_id,
          r.property_id,
          r.date_from,
          r.date_to,
          r.name,
          r.sur_name,
          aa.building,
          ma.city,
          b.building_name
        FROM reservations r
        LEFT JOIN apartment_attributes aa ON r.property_id = aa.internal_name
        LEFT JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
        LEFT JOIN buildings b ON b.building_name = ma.multi_building
        WHERE r.reservation_status = 'active'
        ORDER BY r.date_from DESC
        LIMIT 20000
      `;
      const reservationResults = await this.dataSource.query(reservationQuery);

      reservationResults.forEach((row) => {
        if (
          row.reservation_id &&
          !seenValues.has(row.reservation_id.toString())
        ) {
          linkIdOptions.push({
            value: row.reservation_id.toString(),
            label: ` ${row.name + ' ' + row.sur_name} ${row.reservation_id}(${row.date_from + '-' + row.date_to})`,
            type: 'reservation',
            context: `${row.city || 'Unknown City'} - ${row.building || 'Unknown Building'}`,
          });
          seenValues.add(row.reservation_id.toString());
        }
      });

      return linkIdOptions;
    } catch (error) {
      console.error('Error fetching link ID options:', error);
      // Fallback to existing tasks if external data fails
      const fallbackQuery = `
        SELECT DISTINCT link_id, task_parent, COUNT(*) as count 
        FROM tasks 
        GROUP BY link_id, task_parent 
        ORDER BY count DESC, link_id ASC
      `;
      const result = await this.dataSource.query(fallbackQuery);

      return result.map((row) => ({
        value: row.link_id,
        label: `${row.link_id} (${row.task_parent})`,
        type: row.task_parent,
        context: `${row.count} tasks`,
      }));
    }
  }

  async searchReservations(searchQuery: string): Promise<any> {
    try {
      const searchTerm = `%${searchQuery}%`;

      const reservationQuery = `
        SELECT 
          r.reservation_id,
          r.property_id,
          r.date_from,
          r.date_to,
          r.name,
          r.sur_name,
          r.email,
          r.phone,
          aa.building,
          ma.city
        FROM reservations r
        LEFT JOIN apartment_attributes aa ON r.property_id = aa.internal_name
        LEFT JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
        WHERE r.reservation_status = 'active'
        AND (
          r.name LIKE ? OR
          r.sur_name LIKE ? OR
          r.property_id LIKE ? OR
          r.email LIKE ? OR
          r.phone LIKE ?
        )
        ORDER BY r.date_from DESC
      `;

      const reservationResults = await this.dataSource.query(reservationQuery, [
        searchTerm,
        searchTerm,
        searchTerm,
        searchTerm,
        searchTerm,
      ]);
      return {
        linkIdOptions: reservationResults.map((row) => ({
          value: row.reservation_id.toString(),
          label: ` ${row.name + ' ' + row.sur_name} ${row.reservation_id}(${row.date_from + '-' + row.date_to})`,
          type: 'reservation',
          context: `${row.city || 'Unknown City'} - ${row.building || 'Unknown Building'}`,
        })),
      };
    } catch (error) {
      console.error('Error searching reservations:', error);
      throw new Error('Failed to search reservations');
    }
  }

  private async getTaskParentOptions(): Promise<TaskParentOptionDto[]> {
    return [
      {
        value: TaskParent.COMPANY,
        label: 'Company Task',
        description:
          'Tasks not linked to a specific location (Hyatus company-wide)',
      },
      {
        value: TaskParent.RESERVATION,
        label: 'Reservation Task',
        description: 'Tasks associated with specific reservations',
      },
      {
        value: TaskParent.MULTIUNIT,
        label: 'Multiunit Task',
        description: 'Tasks for multiunit properties',
      },
      {
        value: TaskParent.BUILDING,
        label: 'Building Task',
        description: 'Tasks for specific buildings',
      },
      {
        value: TaskParent.CITY,
        label: 'City Task',
        description: 'Tasks for city-wide operations',
      },
      {
        value: TaskParent.INTERNAL_NAME,
        label: 'Property Task',
        description: 'Tasks for internal property management',
      },
    ];
  }

  private async getUserOptions(): Promise<UserOptionDto[]> {
    try {
      // Get users with admin or supervisor roles (assuming supervisor role exists or using admin)
      const users = await this.userModel.find().lean();
      return users.map((user) => ({
        value: user._id.toString(),
        id: user._id.toString(), // User MongoDB ID
        label: user.username || user.email,
        role: user.role,
        email: user.email,
        breezeway_user_id: user.breezeway_user_id?.toString() || '',
      }));
    } catch (error) {
      console.error('Error fetching user options:', error);
      return [];
    }
  }

  private async getPriorityOptions(): Promise<PriorityOptionDto[]> {
    const query = `
      SELECT priority, COUNT(*) as count 
      FROM tasks 
      GROUP BY priority
    `;
    const result = await this.dataSource.query(query);
    const priorityCounts = result.reduce((acc, row) => {
      acc[row.priority] = row.count;
      return acc;
    }, {});

    return [
      {
        value: TaskPriority.URGENT,
        label: 'Urgent',
        color: '#FF0000',
        icon: '🔺',
        count: priorityCounts[TaskPriority.URGENT] || 0,
      },
      {
        value: TaskPriority.HIGH,
        label: 'High',
        color: '#FF8C00',
        icon: '🔶',
        count: priorityCounts[TaskPriority.HIGH] || 0,
      },
      {
        value: TaskPriority.MEDIUM,
        label: 'Medium',
        color: '#008000',
        icon: '🟩',
        count: priorityCounts[TaskPriority.MEDIUM] || 0,
      },
      {
        value: TaskPriority.LOW,
        label: 'Low',
        color: '#0000FF',
        icon: '🔽',
        count: priorityCounts[TaskPriority.LOW] || 0,
      },
      {
        value: TaskPriority.WATCH,
        label: 'Watch',
        color: '#800080',
        icon: '🟣',
        count: priorityCounts[TaskPriority.WATCH] || 0,
      },
    ];
  }

  private async getStatusOptions(): Promise<StatusOptionDto[]> {
    const query = `
      SELECT status, COUNT(*) as count 
      FROM tasks 
      GROUP BY status
    `;
    const result = await this.dataSource.query(query);
    const statusCounts = result.reduce((acc, row) => {
      acc[row.status] = row.count;
      return acc;
    }, {});

    return [
      {
        value: 'todo',
        label: 'To Do',
        color: '#E3F2FD',
        count: statusCounts['todo'] || 0,
      },
      {
        value: 'in_progress',
        label: 'In Progress',
        color: '#FFF3E0',
        count: statusCounts['in_progress'] || 0,
      },
      {
        value: 'under_review',
        label: 'Under Review',
        color: '#F3E5F5',
        count: statusCounts['under_review'] || 0,
      },
      {
        value: 'done',
        label: 'Done',
        color: '#E8F5E8',
        count: statusCounts['done'] || 0,
      },
    ];
  }

  private async getCategoryOptions(): Promise<CategoryOptionDto[]> {
    const query = `
      SELECT category, COUNT(*) as count 
      FROM tasks 
      GROUP BY category 
      ORDER BY count DESC
    `;
    const result = await this.dataSource.query(query);

    const categoryLabels = {
      [TaskCategory.HOUSEKEEPING]: 'Housekeeping',
      [TaskCategory.MAINTENANCE]: 'Maintenance',
      [TaskCategory.GUEST_SATISFACTION]: 'Guest Satisfaction',
      [TaskCategory.QUICK_ALERT]: 'Quick Alert',
      [TaskCategory.GENERAL]: 'General',
    };

    return result.map((row) => ({
      value: row.category,
      label: categoryLabels[row.category] || row.category,
      count: row.count,
    }));
  }

  /**
   * Populate assigned_user_name from MongoDB for a batch of tasks
   * More efficient than fetching one by one
   */
  private async populateUserNames(tasks: any[]): Promise<void> {
    // Get unique user IDs
    const userIds = [
      ...new Set(tasks.map((t) => t.assigned_user_id).filter(Boolean)),
    ];

    if (userIds.length === 0) return;

    try {
      // Fetch all users in one query
      const users = await this.userModel
        .find({ _id: { $in: userIds } })
        .exec();
      const userMap = new Map(users.map((u) => [u._id.toString(), u]));

      // Populate names for all tasks
      for (const task of tasks) {
        if (task.assigned_user_id) {
          const user = userMap.get(task.assigned_user_id.toString());
          if (user) {
            task.assigned_user_name =
              `${user.username || ''} (${user.email || ''})`.trim();
          }
        }
      }
    } catch (error) {
      this.logger.warn(`Failed to fetch users from MongoDB: ${error.message}`);
    }
  }

  private mapTaskToDto(task: any): TaskDto {
    // Parse attachments if it's a string, otherwise use as-is
    let attachments = undefined;
    if (task.attachments) {
      if (typeof task.attachments === 'string') {
        try {
          attachments = JSON.parse(task.attachments);
        } catch (error) {
          this.logger.error(
            `Failed to parse task attachments: ${error.message}`,
          );
          attachments = undefined;
        }
      } else {
        attachments = task.attachments;
      }
    }
    return {
      id: task.ID,
      link_id: task.link_id,
      task_parent: task.task_parent,
      assigned_user_id: task.assigned_user_id,
      assigned_user_name: task.assigned_user_name || undefined, // Populated from MongoDB
      priority: task.priority,
      description: task.description,
      status: task.status === 'pending' ? 'todo' : task.status,
      engagement_status: task.engagement_status,
      name: task.name,
      snooze_date: task.snoozed_date,
      auto_generated: task.auto_generated,
      due_date: task.due_date,
      start_date: task.start_date,
      category: task.category,
      subcategory: task.subcategory || undefined,
      order: task.order || 0,
      created_at: task.created_at,
      updated_at: task.updated_at,
      is_breezeway: task.breezeway == 1 ? true : false,
      external_id: task.external_id,
      tags: this.parseTagsFromDatabase(task.tags),
      attachments: attachments,
    };
  }

  private async getTagOptions(): Promise<TagOptionDto[]> {
    const query = `
      SELECT 
        JSON_UNQUOTE(JSON_EXTRACT(tags, CONCAT('$[', numbers.n, ']'))) as tag,
        COUNT(*) as count
      FROM tasks
      CROSS JOIN (
        SELECT 0 as n UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 
        UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9
      ) numbers
      WHERE JSON_LENGTH(tags) > numbers.n
        AND JSON_UNQUOTE(JSON_EXTRACT(tags, CONCAT('$[', numbers.n, ']'))) IS NOT NULL
        AND JSON_UNQUOTE(JSON_EXTRACT(tags, CONCAT('$[', numbers.n, ']'))) <> ''
      GROUP BY tag
      ORDER BY count DESC, tag ASC
    `;

    try {
      const result = await this.dataSource.query(query);
      return result.map((row: any) => ({
        value: row.tag,
        label: row.tag,
        count: row.count,
      }));
    } catch (error) {
      // Fallback for databases that don't support JSON functions
      console.warn(
        'JSON functions not supported, falling back to simple tag extraction',
      );
      return [];
    }
  }

  // Helper method to normalize tags from various input formats
  private normalizeTags(tags: any): string[] {
    if (!tags) return [];

    // If it's already an array, return as-is
    if (Array.isArray(tags)) {
      return tags
        .filter((tag) => tag && typeof tag === 'string')
        .map((tag) => tag.trim());
    }

    // If it's a string, split by comma
    if (typeof tags === 'string') {
      return tags
        .split(',')
        .map((tag) => tag.trim())
        .filter((tag) => tag.length > 0);
    }

    // If it's something else, return empty array
    return [];
  }

  // Helper method to parse tags from database (handles both JSON and string formats)
  private parseTagsFromDatabase(tags: any): string[] {
    if (!tags) return [];

    // If it's already an array, return as-is
    if (Array.isArray(tags)) {
      return tags
        .filter((tag) => tag && typeof tag === 'string')
        .map((tag) => tag.trim());
    }

    // If it's a string, try to parse as JSON first
    if (typeof tags === 'string') {
      try {
        const parsed = JSON.parse(tags);
        if (Array.isArray(parsed)) {
          return parsed
            .filter((tag) => tag && typeof tag === 'string')
            .map((tag) => tag.trim());
        }
      } catch (error) {
        // If JSON parsing fails, treat as comma-separated string
        return tags
          .split(',')
          .map((tag) => tag.trim())
          .filter((tag) => tag.length > 0);
      }
    }

    // If it's something else, return empty array
    return [];
  }

  // Helper method to calculate date status
  getDateStatus(startDate: Date, dueDate: Date): DateStatus {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const start = new Date(
      startDate.getFullYear(),
      startDate.getMonth(),
      startDate.getDate(),
    );
    const due = new Date(
      dueDate.getFullYear(),
      dueDate.getMonth(),
      dueDate.getDate(),
    );

    if (today > due) {
      return DateStatus.PAST_DUE;
    } else if (today >= start) {
      return DateStatus.READY_TO_START;
    } else {
      return DateStatus.BEFORE_START;
    }
  }

  // Method to check and auto-confirm snoozed tasks
  async checkAndAutoConfirmSnoozedTasks(): Promise<void> {
    const now = new Date();
    const query = `
      UPDATE tasks 
      SET engagement_status = 'confirmed', updated_at = ?
      WHERE engagement_status = 'snoozed' 
      AND snoozed_date IS NOT NULL 
      AND snoozed_date <= ?
    `;

    await this.dataSource.query(query, [now, now]);
  }

  // Method to void an autogenerated task
  async voidAutogeneratedTask(id: number, user: any): Promise<TaskDto> {
    const task = await this.getTaskById(id, user);

    if (!task.auto_generated) {
      throw new BadRequestException('Task is not auto-generated');
    }

    const now = new Date();
    const query =
      'UPDATE tasks SET engagement_status = "voided", updated_at = ? WHERE id = ?';

    await this.dataSource.query(query, [now, id]);

    // Log the action
    await this.createTaskLog(
      id.toString(),
      'task_voided',
      {
        action: 'voided_autogenerated',
        user_id: user.id || user.email,
        timestamp: now.toISOString(),
      },
      user.id || user.email,
    );

    return this.getTaskById(id, user);
  }

  // Method to remove autogenerated status from a task
  async removeAutogeneratedStatus(id: number, user: any): Promise<TaskDto> {
    const task = await this.getTaskById(id, user);

    if (!task.auto_generated) {
      throw new BadRequestException('Task is not auto-generated');
    }

    const now = new Date();
    const query =
      'UPDATE tasks SET auto_generated = false, updated_at = ? WHERE id = ?';

    await this.dataSource.query(query, [now, id]);

    // Log the action
    await this.createTaskLog(
      id.toString(),
      'autogenerated_removed',
      {
        action: 'removed_autogenerated_status',
        user_id: user.id || user.email,
        timestamp: now.toISOString(),
      },
      user.id || user.email,
    );

    return this.getTaskById(id, user);
  }

  // Comment-related methods
  async createComment(
    createCommentDto: CreateCommentDto,
    user: any,
    files?: Express.Multer.File[],
  ): Promise<CommentDto> {
    // Determine parent_type and link_id
    // Empty strings are already transformed to undefined by the DTO @Transform decorator
    const parent_type = createCommentDto.parent_type || 'task';
    let link_id = createCommentDto.link_id;

    // If task_id is provided for backward compatibility, use it as link_id for task type
    if (createCommentDto.task_id && parent_type === 'task') {
      link_id = createCommentDto.task_id.toString();
      // Verify task exists and user has access
      await this.getTaskById(createCommentDto.task_id, user);
    }

    // Upload files to S3 if provided
    let attachments = null;
    if (files && files.length > 0) {
      try {
        const uploadedFiles = await this.s3UploadService.uploadMultipleFiles(
          files,
          'comment-attachments',
          'comment',
          'temp', // Will be updated after comment is created
        );
        attachments = JSON.stringify(uploadedFiles);
      } catch (error) {
        this.logger.error(
          `Failed to upload comment attachments: ${error.message}`,
        );
        throw new BadRequestException(
          `Failed to upload attachments: ${error.message}`,
        );
      }
    }

    const now = new Date();

    // Process tags if provided
    const tags =
      createCommentDto.tags && createCommentDto.tags.length > 0
        ? JSON.stringify(createCommentDto.tags)
        : null;

    const query = `
      INSERT INTO task_comments (
        task_id, content, parent_type, link_id, user_id, user_email, 
        comment_type, attachments, tags, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const values = [
      createCommentDto.task_id || null,
      createCommentDto.content,
      parent_type,
      link_id,
      user.id || user.email,
      user.email,
      createCommentDto.comment_type || 'user',
      attachments,
      tags,
      now,
      now,
    ];

    try {
      const result = await this.dataSource.query(query, values);
      const commentId = result.insertId;

      // Log the comment creation if it's a task comment
      if (createCommentDto.task_id) {
        await this.createTaskLog(
          createCommentDto.task_id.toString(),
          'comment_added',
          {
            comment_id: commentId,
            content: createCommentDto.content,
            action: 'comment_added',
            user_id: user.id || user.email,
            timestamp: now,
          },
        );

        // Send push notification to task assignee (if not the commenter)
        try {
          const task = await this.getTaskById(createCommentDto.task_id, user);
          if (
            task.assigned_user_id &&
            task.assigned_user_id !== (user.id || user.email)
          ) {
            const commenterName = user.name || user.email || 'Someone';
            await this.mobileNotificationsService.notifyCommentAdded(
              task.assigned_user_id,
              task.id,
              task.name || task.description?.substring(0, 50) || 'Task',
              commenterName,
            );
          }
        } catch (error) {
          this.logger.error(
            `Failed to send comment notification: ${error.message}`,
          );
          // Don't fail comment creation if notification fails
        }
      }

      return this.getCommentById(commentId);
    } catch (error) {
      // If comment creation fails, delete uploaded files
      if (attachments) {
        try {
          const uploadedFiles = JSON.parse(attachments);
          await this.s3UploadService.deleteMultipleFiles(
            uploadedFiles.map((f) => f.url),
          );
        } catch (deleteError) {
          this.logger.error(
            `Failed to cleanup uploaded files: ${deleteError.message}`,
          );
        }
      }
      throw new BadRequestException(
        'Failed to create comment: ' + error.message,
      );
    }
  }

  async getTaskComments(
    taskId: number,
    user: any,
    page: number = 1,
    limit: number = 50,
    tags?: string,
  ): Promise<CommentsResponseDto> {
    // Verify task exists and user has access
    await this.getTaskById(taskId, user);

    const offset = (page - 1) * limit;

    // Build WHERE conditions
    const conditions = ['task_id = ?', 'deleted_at IS NULL'];
    const params: any[] = [taskId];

    // Handle tag filtering
    if (tags) {
      const tagList = tags
        .split(',')
        .map((tag) => tag.trim())
        .filter((tag) => tag);
      if (tagList.length > 0) {
        // Use JSON_CONTAINS to match comments that have ANY of the specified tags
        const tagConditions = tagList
          .map(() => 'JSON_CONTAINS(tags, ?)')
          .join(' OR ');
        conditions.push(`(${tagConditions})`);
        tagList.forEach((tag) => params.push(JSON.stringify(tag)));
      }
    }

    const whereClause = conditions.join(' AND ');

    const countQuery = `SELECT COUNT(*) as total FROM task_comments WHERE ${whereClause}`;
    const countResult = await this.dataSource.query(countQuery, params);
    const total = countResult[0].total;

    const query = `
      SELECT * FROM task_comments 
      WHERE ${whereClause}
      ORDER BY created_at DESC 
      LIMIT ${limit} OFFSET ${offset}
    `;

    const comments = await this.dataSource.query(query, params);
    const enrichedComments = await this.enrichCommentsWithUserData(comments);

    return {
      comments: enrichedComments.map((comment) =>
        this.mapCommentToDto(comment),
      ),
      total,
      page,
      limit,
    };
  }

  async findComments(
    findCommentsDto: FindCommentsDto,
    user: any,
  ): Promise<CommentsResponseDto> {
    const page = findCommentsDto.page || 1;
    const limit = findCommentsDto.limit || 50;
    const offset = (page - 1) * limit;

    // Build WHERE conditions
    const conditions = ['deleted_at IS NULL'];
    const params = [];

    if (findCommentsDto.parent_type) {
      conditions.push('parent_type = ?');
      params.push(findCommentsDto.parent_type);
    }

    if (findCommentsDto.link_id) {
      conditions.push('link_id = ?');
      params.push(findCommentsDto.link_id);
    }

    if (findCommentsDto.comment_type) {
      conditions.push('comment_type = ?');
      params.push(findCommentsDto.comment_type);
    }

    if (findCommentsDto.search) {
      conditions.push('(content LIKE ? OR link_id LIKE ?)');
      const searchTerm = `%${findCommentsDto.search}%`;
      params.push(searchTerm, searchTerm);
    }

    if (findCommentsDto.user_email) {
      conditions.push('user_email = ?');
      params.push(findCommentsDto.user_email);
    }

    // Handle tag filtering
    if (findCommentsDto.tags) {
      const tagList = findCommentsDto.tags
        .split(',')
        .map((tag) => tag.trim())
        .filter((tag) => tag);
      if (tagList.length > 0) {
        // Use JSON_CONTAINS to match comments that have ANY of the specified tags
        const tagConditions = tagList
          .map(() => 'JSON_CONTAINS(tags, ?)')
          .join(' OR ');
        conditions.push(`(${tagConditions})`);
        tagList.forEach((tag) => params.push(JSON.stringify(tag)));
      }
    }

    const whereClause = conditions.join(' AND ');

    const countQuery = `SELECT COUNT(*) as total FROM task_comments WHERE ${whereClause}`;
    const countResult = await this.dataSource.query(countQuery, params);
    const total = countResult[0].total;

    const query = `
      SELECT * FROM task_comments 
      WHERE ${whereClause}
      ORDER BY created_at DESC 
      LIMIT ${limit} OFFSET ${offset}
    `;

    const comments = await this.dataSource.query(query, params);
    const enrichedComments = await this.enrichCommentsWithUserData(comments);

    return {
      comments: enrichedComments.map((comment) =>
        this.mapCommentToDto(comment),
      ),
      total,
      page,
      limit,
    };
  }

  async updateComment(
    commentId: number,
    updateCommentDto: UpdateCommentDto,
    user: any,
    files?: Express.Multer.File[],
  ): Promise<CommentDto> {
    const comment = await this.getCommentById(commentId);

    // Only verify task access if this is a task comment
    if (comment.parent_type === 'task' && comment.task_id) {
      await this.getTaskById(comment.task_id, user);
    }

    // Only comment author or admin can update
    // if (user.role !== 'admin') {
    //   throw new BadRequestException('You can only update your own comments');
    // }

    // Handle file uploads
    let newAttachments = [];
    if (files && files.length > 0) {
      try {
        const uploadedFiles = await this.s3UploadService.uploadMultipleFiles(
          files,
          'comment-attachments',
          'comment',
          commentId,
        );
        newAttachments = uploadedFiles;
      } catch (error) {
        this.logger.error(
          `Failed to upload comment attachments: ${error.message}`,
        );
        throw new BadRequestException(
          `Failed to upload attachments: ${error.message}`,
        );
      }
    }

    const now = new Date();
    const updateFields: string[] = [];
    const updateValues: any[] = [];

    if (updateCommentDto.content !== undefined) {
      updateFields.push('content = ?');
      updateValues.push(updateCommentDto.content);
    }

    // Handle tags update
    if (updateCommentDto.tags !== undefined) {
      updateFields.push('tags = ?');
      const tags =
        updateCommentDto.tags && updateCommentDto.tags.length > 0
          ? JSON.stringify(updateCommentDto.tags)
          : null;
      updateValues.push(tags);
    }

    // Handle attachments update
    if (
      newAttachments.length > 0 ||
      updateCommentDto.attachments !== undefined
    ) {
      // Merge existing attachments with new ones
      const existingAttachments = comment.attachments || [];
      const finalAttachments = [...existingAttachments, ...newAttachments];

      updateFields.push('attachments = ?');
      updateValues.push(JSON.stringify(finalAttachments));
    }

    if (updateFields.length === 0) {
      return comment;
    }

    updateFields.push('updated_at = ?');
    updateValues.push(now);
    updateValues.push(commentId);

    const query = `UPDATE task_comments SET ${updateFields.join(', ')} WHERE id = ?`;
    await this.dataSource.query(query, updateValues);

    // Log the comment update only if it's a task comment
    if (comment.parent_type === 'task' && comment.task_id) {
      await this.createTaskLog(comment.task_id.toString(), 'comment_updated', {
        comment_id: commentId,
        old_content: comment.content,
        new_content: updateCommentDto.content || comment.content,
        action: 'comment_updated',
        user_id: user.id || user.email,
        timestamp: now,
      });
    }

    return this.getCommentById(commentId);
  }

  async deleteComment(commentId: number, user: any): Promise<void> {
    const comment = await this.getCommentById(commentId);

    // Only verify task access if this is a task comment
    if (comment.parent_type === 'task' && comment.task_id) {
      await this.getTaskById(comment.task_id, user);
    }

    // Only comment author or admin can delete
    // if (user.role !== 'admin') {
    //   throw new BadRequestException('You can only delete your own comments');
    // }

    // Soft delete the comment
    const query = 'UPDATE task_comments SET deleted_at = ? WHERE id = ?';
    const now = new Date();
    await this.dataSource.query(query, [now, commentId]);

    // Log the comment deletion only if it's a task comment
    if (comment.parent_type === 'task' && comment.task_id) {
      await this.createTaskLog(comment.task_id.toString(), 'comment_deleted', {
        comment_id: commentId,
        content: comment.content,
        action: 'comment_deleted',
        user_id: user.id || user.email,
        timestamp: now,
      });
    }
  }

  private async getCommentById(commentId: number): Promise<CommentDto> {
    const query = 'SELECT * FROM task_comments WHERE id = ?';
    const result = await this.dataSource.query(query, [commentId]);

    if (!result || result.length === 0) {
      throw new NotFoundException(`Comment with ID ${commentId} not found`);
    }

    const [enriched] = await this.enrichCommentsWithUserData(result);
    return this.mapCommentToDto(enriched || result[0]);
  }

  private async enrichCommentsWithUserData(comments: any[]): Promise<any[]> {
    if (!comments || comments.length === 0) {
      return comments;
    }

    // Collect distinct user identifiers
    const emails = new Set<string>();
    const ids = new Set<string>();

    for (const comment of comments) {
      if (comment.user_email) {
        // Keep original casing for DB query; we'll normalize only for map lookups
        emails.add(String(comment.user_email));
      }
      if (comment.user_id) {
        ids.add(String(comment.user_id));
      }
    }

    if (emails.size === 0 && ids.size === 0) {
      return comments;
    }

    // Filter user_ids to only valid Mongo ObjectId strings to avoid cast errors
    const objectIdRegex = /^[0-9a-fA-F]{24}$/;
    const validIds = Array.from(ids).filter((id) => objectIdRegex.test(id));

    // Build Mongo query conditions safely
    const orConditions: any[] = [];
    if (emails.size > 0) {
      orConditions.push({ email: { $in: Array.from(emails) } });
    }
    if (validIds.length > 0) {
      orConditions.push({ _id: { $in: validIds } });
    }

    if (orConditions.length === 0) {
      return comments;
    }

    // Fetch matching users from Mongo and Calamari employees (for real first/last names)
    const [users, employees] = await Promise.all([
      this.userModel
        .find(
          { $or: orConditions },
          {
            username: 1,
            email: 1,
            slack_profile_id: 1,
          },
        )
        .exec(),
      this.usersService.getCachedCalamariEmployees().catch(() => [] as any[]),
    ]);

    const userByEmail = new Map<string, any>();
    const userById = new Map<string, any>();
    const employeeByEmail = new Map<string, any>();

    for (const user of users) {
      if (user.email) {
        userByEmail.set(String(user.email).toLowerCase(), user);
      }
      if (user._id) {
        userById.set(String(user._id), user);
      }
    }

    // Build Calamari employee map by email (lowercased)
    for (const emp of employees) {
      const email = (emp?.email || emp?.mail || '')
        .toString()
        .trim()
        .toLowerCase();
      if (email) {
        employeeByEmail.set(email, emp);
      }
    }

    // Attach user data to each comment
    return comments.map((comment) => {
      const emailKey = comment.user_email
        ? String(comment.user_email).toLowerCase()
        : undefined;
      const idKey = comment.user_id ? String(comment.user_id) : undefined;

      const user =
        (emailKey && userByEmail.get(emailKey)) ||
        (idKey && userById.get(idKey));

      const employee = emailKey ? employeeByEmail.get(emailKey) : undefined;

      if (!user && !employee) {
        return comment;
      }

      const username =
        user?.username || user?.email || comment.user_email || '';

      // Prefer real first/last name from Calamari employee if available
      let firstName = (employee?.firstName || employee?.name || '')
        .toString()
        .trim();
      let lastName = (employee?.lastName || '').toString().trim();

      // Fallback: derive from username if Calamari doesn't have names
      if (!firstName && username) {
        const parts = username.trim().split(/\s+/);
        firstName = parts[0] || '';
        lastName = parts.slice(1).join(' ') || '';
      }

      const fullName =
        [firstName, lastName].filter((p) => p && p.length > 0).join(' ') ||
        username ||
        comment.user_email;

      const slackProfileId = user?.slack_profile_id;
      const slackProfileUrl = slackProfileId
        ? `https://hyatus.slack.com/team/${slackProfileId}`
        : undefined;

      return {
        ...comment,
        username,
        user_full_name: fullName,
        slack_profile_id: slackProfileId,
        slack_profile_url: slackProfileUrl,
        // Zendesk-like camelCase fields
        slackProfileId,
        slackUrl: slackProfileUrl,
        person: {
          firstName: firstName || username || comment.user_email,
          lastName,
          email: (user && user.email) || comment.user_email,
        },
      };
    });
  }

  private mapCommentToDto(comment: any): CommentDto {
    // Parse attachments if it's a string, otherwise use as-is
    let attachments = undefined;
    if (comment.attachments) {
      if (typeof comment.attachments === 'string') {
        try {
          attachments = JSON.parse(comment.attachments);
        } catch (error) {
          this.logger.error(
            `Failed to parse comment attachments: ${error.message}`,
          );
          attachments = undefined;
        }
      } else {
        attachments = comment.attachments;
      }
    }
    return {
      id: comment.id,
      task_id: comment.task_id,
      content: comment.content,
      parent_type: comment.parent_type,
      link_id: comment.link_id,
      user_id: comment.user_id,
      user_email: comment.user_email,
      username: comment.username,
      user_full_name: comment.user_full_name,
      slack_profile_id: comment.slack_profile_id,
      slack_profile_url: comment.slack_profile_url,
      comment_type: comment.comment_type,
      is_pinned: comment.is_pinned,
      attachments: attachments,
      created_at: comment.created_at,
      updated_at: comment.updated_at,
      deleted_at: comment.deleted_at,
      tags: Array.isArray(comment.tags) ? comment.tags : [comment.tags],
    };
  }

  /**
   * Update task embeddings by calling the external API
   */
  private async updateTaskEmbeddings(taskId: string | number): Promise<void> {
    try {
      const url = `https://fast.gptpricing.com/tasks/create-task-embeddings?task_id=${taskId.toString()}`;

      await firstValueFrom(
        this.httpService.post(
          url,
          {},
          {
            headers: {
              'Content-Type': 'application/json',
            },
            timeout: 60000, // 30 second timeout
          },
        ),
      );

      // Update the embeddings_updated_at timestamp in the database
      await this.dataSource.query(
        'UPDATE tasks SET embeddings_updated_at = NOW() WHERE id = ?',
        [taskId],
      );

      console.log(`Successfully updated embeddings for task ${taskId}`);
    } catch (error) {
      console.error(
        `Failed to update embeddings for task ${taskId}:`,
        error.message,
      );
      // Don't throw error to avoid breaking the main task operation
    }
  }

  /**
   * Send Slack notification when a task is assigned or reassigned to a user
   */
  private async sendTaskAssignmentNotification(
    task: TaskDto,
    action: 'assigned' | 'reassigned',
  ): Promise<void> {
    try {
      // Skip if no assigned user or empty string
      if (!task.assigned_user_id || task.assigned_user_id.trim() === '') {
        return;
      }

      // Get user by assigned_user_id (which could be email or user ID)
      const user = await this.userModel
        .findOne({
          $or: [
            { email: task.assigned_user_id },
            { _id: task.assigned_user_id },
          ],
        })
        .exec();

      if (!user || !user.slack_profile_id) {
        console.log(
          `No Slack profile ID found for user: ${task.assigned_user_id}`,
        );
        return;
      }

      // Create task link with search parameter
      const taskUrl = `${keys.frontendUrl}/dashboard/tasks?search=${task.id}`;

      // Format due date
      const dueDate = new Date(task.due_date).toLocaleDateString('en-US', {
        weekday: 'short',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });

      // Create message based on action
      const actionText =
        action === 'assigned' ? 'assigned to you' : 'reassigned to you';
      const emoji = action === 'assigned' ? '📋' : '🔄';

      const message = `${emoji} *Task ${actionText}*

*Name:* ${task.name || 'Untitled Task'}
*Description:* ${task.description}

*Task Parent:* ${task.task_parent}
📍 *Location:* ${task.link_id}
⏰ *Due:* ${dueDate}
🔥 *Priority:* ${task.priority}
📊 *Status:* ${task.status}

<${taskUrl}|View Task Details>`;

      // Send direct message to user
      await this.slackClient.chat.postMessage({
        channel: user.slack_profile_id,
        text: `Task ${actionText}: ${task.name || 'Untitled Task'}`,
        blocks: [
          {
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: message,
            },
          },
          {
            type: 'actions',
            elements: [
              {
                type: 'button',
                text: {
                  type: 'plain_text',
                  text: 'View Task',
                },
                url: taskUrl,
                style: 'primary',
              },
            ],
          },
        ],
      });

      console.log(
        `Slack notification sent to ${user.email} (${user.slack_profile_id}) for task ${task.id}`,
      );
    } catch (error) {
      console.error('Failed to send Slack notification:', error);
      // Don't throw error to avoid breaking task creation/update
    }
  }

  // ===============================
  // SUBCATEGORY MANAGEMENT METHODS
  // ===============================

  async getAllSubcategories(): Promise<SubcategoriesListDto> {
    const query = `
      SELECT 
        subcategory as name,
        COUNT(*) as taskCount
      FROM tasks
      WHERE subcategory IS NOT NULL AND subcategory != ''
      GROUP BY subcategory
      ORDER BY taskCount DESC, subcategory ASC
    `;

    const result = await this.dataSource.query(query);

    return {
      subcategories: result.map((row: any) => ({
        name: row.name,
        taskCount: row.taskCount,
      })),
      total: result.length,
    };
  }

  async updateSubcategory(
    updateSubcategoryDto: UpdateSubcategoryDto,
  ): Promise<{ updated: number }> {
    // Check if old subcategory exists
    const checkQuery =
      'SELECT COUNT(*) as count FROM tasks WHERE subcategory = ?';
    const checkResult = await this.dataSource.query(checkQuery, [
      updateSubcategoryDto.oldName,
    ]);

    if (checkResult[0].count === 0) {
      throw new NotFoundException(
        `Subcategory "${updateSubcategoryDto.oldName}" not found`,
      );
    }

    // Check if new name already exists (and is different from old name)
    if (updateSubcategoryDto.oldName !== updateSubcategoryDto.newName) {
      const existsQuery =
        'SELECT COUNT(*) as count FROM tasks WHERE subcategory = ?';
      const existsResult = await this.dataSource.query(existsQuery, [
        updateSubcategoryDto.newName,
      ]);

      if (existsResult[0].count > 0) {
        throw new BadRequestException(
          `Subcategory "${updateSubcategoryDto.newName}" already exists`,
        );
      }
    }

    // Get all task IDs that will be affected
    const getTaskIdsQuery = 'SELECT id FROM tasks WHERE subcategory = ?';
    const affectedTasks = await this.dataSource.query(getTaskIdsQuery, [
      updateSubcategoryDto.oldName,
    ]);

    // Update all tasks with the old subcategory name
    const updateQuery =
      'UPDATE tasks SET subcategory = ? WHERE subcategory = ?';
    const result = await this.dataSource.query(updateQuery, [
      updateSubcategoryDto.newName,
      updateSubcategoryDto.oldName,
    ]);

    // Update embeddings for all affected tasks
    for (const task of affectedTasks) {
      await this.updateTaskEmbeddings(task.id);
    }

    return { updated: result.affectedRows };
  }

  async deleteSubcategory(
    deleteSubcategoryDto: DeleteSubcategoryDto,
  ): Promise<{ deleted: number }> {
    // Check if subcategory exists
    const checkQuery =
      'SELECT COUNT(*) as count FROM tasks WHERE subcategory = ?';
    const checkResult = await this.dataSource.query(checkQuery, [
      deleteSubcategoryDto.name,
    ]);

    if (checkResult[0].count === 0) {
      throw new NotFoundException(
        `Subcategory "${deleteSubcategoryDto.name}" not found`,
      );
    }

    // Get all task IDs that will be affected
    const getTaskIdsQuery = 'SELECT id FROM tasks WHERE subcategory = ?';
    const affectedTasks = await this.dataSource.query(getTaskIdsQuery, [
      deleteSubcategoryDto.name,
    ]);

    // Set subcategory to null for all tasks using it
    const deleteQuery =
      'UPDATE tasks SET subcategory = NULL WHERE subcategory = ?';
    const result = await this.dataSource.query(deleteQuery, [
      deleteSubcategoryDto.name,
    ]);

    // Update embeddings for all affected tasks
    for (const task of affectedTasks) {
      await this.updateTaskEmbeddings(task.id);
    }

    return { deleted: result.affectedRows };
  }

  // ===============================
  // TAG MANAGEMENT METHODS
  // ===============================

  async getAllTags(): Promise<TagsListDto> {
    const query = `
      SELECT 
        TRIM(JSON_UNQUOTE(JSON_EXTRACT(tags, CONCAT('$[', numbers.n, ']')))) as name,
        COUNT(*) as taskCount
      FROM tasks
      CROSS JOIN (
        SELECT 0 as n UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 
        UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9
      ) numbers
      WHERE JSON_LENGTH(tags) > numbers.n
        AND TRIM(JSON_UNQUOTE(JSON_EXTRACT(tags, CONCAT('$[', numbers.n, ']')))) IS NOT NULL
        AND TRIM(JSON_UNQUOTE(JSON_EXTRACT(tags, CONCAT('$[', numbers.n, ']')))) <> ''
      GROUP BY TRIM(LOWER(JSON_UNQUOTE(JSON_EXTRACT(tags, CONCAT('$[', numbers.n, ']')))))
      ORDER BY taskCount DESC, name ASC
    `;

    const result = await this.dataSource.query(query);

    return {
      tags: result.map((row: any) => ({
        name: row.name,
        taskCount: row.taskCount,
      })),
      total: result.length,
    };
  }

  async updateTag(updateTagDto: UpdateTagDto): Promise<{ updated: number }> {
    // Check if old tag exists in any tasks
    const checkQuery =
      'SELECT COUNT(*) as count FROM tasks WHERE JSON_CONTAINS(tags, JSON_QUOTE(?))';
    const checkResult = await this.dataSource.query(checkQuery, [
      updateTagDto.oldName,
    ]);

    if (checkResult[0].count === 0) {
      throw new NotFoundException(`Tag "${updateTagDto.oldName}" not found`);
    }

    // Get all tasks that contain the old tag
    const tasksQuery =
      'SELECT id, tags FROM tasks WHERE JSON_CONTAINS(tags, JSON_QUOTE(?))';
    const tasksWithTag = await this.dataSource.query(tasksQuery, [
      updateTagDto.oldName,
    ]);

    let updatedCount = 0;
    const updatedTaskIds: number[] = [];

    // Update each task's tags array
    for (const task of tasksWithTag) {
      try {
        // Safely parse the tags, handle cases where it might not be valid JSON
        let tags: string[] = [];
        if (task.tags) {
          try {
            tags = task.tags;
          } catch (parseError) {
            // If parsing fails, try to handle as array or single value
            console.warn(
              `Failed to parse tags for task ${task.id}:`,
              task.tags,
            );
            // Skip this task or treat as empty array
            tags = [];
          }
        }

        const updatedTags = tags.map((tag: string) =>
          tag === updateTagDto.oldName ? updateTagDto.newName : tag,
        );

        await this.dataSource.query('UPDATE tasks SET tags = ? WHERE id = ?', [
          JSON.stringify(updatedTags),
          task.id,
        ]);

        updatedCount++;
        updatedTaskIds.push(task.id);
      } catch (error) {
        console.error(`Error updating tags for task ${task.id}:`, error);
      }
    }

    // Update embeddings for all affected tasks
    for (const taskId of updatedTaskIds) {
      await this.updateTaskEmbeddings(taskId);
    }

    return { updated: updatedCount };
  }

  async deleteTag(deleteTagDto: DeleteTagDto): Promise<{ deleted: number }> {
    // Check if tag exists in any tasks
    const checkQuery =
      'SELECT COUNT(*) as count FROM tasks WHERE JSON_CONTAINS(tags, JSON_QUOTE(?))';
    const checkResult = await this.dataSource.query(checkQuery, [
      deleteTagDto.name,
    ]);

    if (checkResult[0].count === 0) {
      throw new NotFoundException(`Tag "${deleteTagDto.name}" not found`);
    }

    // Get all tasks that contain the tag
    const tasksQuery =
      'SELECT id, tags FROM tasks WHERE JSON_CONTAINS(tags, JSON_QUOTE(?))';
    const tasksWithTag = await this.dataSource.query(tasksQuery, [
      deleteTagDto.name,
    ]);

    let deletedCount = 0;
    const updatedTaskIds: number[] = [];

    // Remove tag from each task's tags array
    for (const task of tasksWithTag) {
      try {
        // Safely parse the tags, handle cases where it might not be valid JSON
        let tags: string[] = [];
        if (task.tags) {
          try {
            tags = task.tags;
          } catch (parseError) {
            console.warn(
              `Failed to parse tags for task ${task.id}:`,
              task.tags,
            );
            tags = [];
          }
        }

        const updatedTags = tags.filter(
          (tag: string) => tag !== deleteTagDto.name,
        );

        await this.dataSource.query('UPDATE tasks SET tags = ? WHERE id = ?', [
          JSON.stringify(updatedTags),
          task.id,
        ]);

        deletedCount++;
        updatedTaskIds.push(task.id);
      } catch (error) {
        console.error(`Error deleting tag from task ${task.id}:`, error);
      }
    }

    // Update embeddings for all affected tasks
    for (const taskId of updatedTaskIds) {
      await this.updateTaskEmbeddings(taskId);
    }

    return { deleted: deletedCount };
  }

  // ===============================
  // TASK TEMPLATE METHODS
  // ===============================

  async createTaskTemplate(
    createTaskTemplateDto: CreateTaskTemplateDto,
  ): Promise<TaskTemplateDto> {
    const now = new Date();
    const query = `
      INSERT INTO task_templates (
        name, description, task_parent, priority, category, subcategory,
        task_description_template, task_name_template, default_tags,
        default_due_offset_hours, default_start_offset_hours, default_engagement_status, 
        usage_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `;

    try {
      const result = await this.dataSource.query(query, [
        createTaskTemplateDto.name,
        createTaskTemplateDto.description || null,
        createTaskTemplateDto.task_parent || null,
        createTaskTemplateDto.priority || null,
        createTaskTemplateDto.category || null,
        createTaskTemplateDto.subcategory || null,
        createTaskTemplateDto.task_description_template || null,
        createTaskTemplateDto.task_name_template || null,
        JSON.stringify(createTaskTemplateDto.default_tags || []),
        createTaskTemplateDto.default_due_offset_hours || null,
        createTaskTemplateDto.default_start_offset_hours || null,
        createTaskTemplateDto.default_engagement_status || 'confirmed',
        now,
        now,
      ]);

      return this.getTaskTemplateById(result.insertId);
    } catch (error) {
      throw new BadRequestException(
        'Failed to create task template: ' + error.message,
      );
    }
  }

  async getAllTaskTemplates(): Promise<TaskTemplatesResponseDto> {
    const query = `
      SELECT * FROM task_templates
      ORDER BY usage_count DESC, name ASC
    `;

    const result = await this.dataSource.query(query);
    return {
      templates: result.map(this.mapTaskTemplateToDto),
      total: result.length,
    };
  }

  async getTaskTemplateById(id: number): Promise<TaskTemplateDto> {
    const query = `SELECT * FROM task_templates WHERE id = ?`;
    const result = await this.dataSource.query(query, [id]);

    if (!result || result.length === 0) {
      throw new NotFoundException(`Task template with ID ${id} not found`);
    }

    return this.mapTaskTemplateToDto(result[0]);
  }

  async updateTaskTemplate(
    id: number,
    updateTaskTemplateDto: UpdateTaskTemplateDto,
  ): Promise<TaskTemplateDto> {
    await this.getTaskTemplateById(id); // Check if exists
    const now = new Date();

    const updateQuery = `
      UPDATE task_templates 
      SET name = ?, description = ?, task_parent = ?, priority = ?, category = ?,
          subcategory = ?, task_description_template = ?, task_name_template = ?,
          default_tags = ?, default_due_offset_hours = ?, default_start_offset_hours = ?,
          default_engagement_status = ?, updated_at = ?
      WHERE id = ?
    `;

    try {
      await this.dataSource.query(updateQuery, [
        updateTaskTemplateDto.name,
        updateTaskTemplateDto.description || null,
        updateTaskTemplateDto.task_parent || null,
        updateTaskTemplateDto.priority || null,
        updateTaskTemplateDto.category || null,
        updateTaskTemplateDto.subcategory || null,
        updateTaskTemplateDto.task_description_template || null,
        updateTaskTemplateDto.task_name_template || null,
        JSON.stringify(updateTaskTemplateDto.default_tags || []),
        updateTaskTemplateDto.default_due_offset_hours || null,
        updateTaskTemplateDto.default_start_offset_hours || null,
        updateTaskTemplateDto.default_engagement_status || 'confirmed',
        now,
        id,
      ]);

      return this.getTaskTemplateById(id);
    } catch (error) {
      throw new BadRequestException(
        'Failed to update task template: ' + error.message,
      );
    }
  }

  async deleteTaskTemplate(id: number): Promise<void> {
    const result = await this.dataSource.query(
      'DELETE FROM task_templates WHERE id = ?',
      [id],
    );

    if (result.affectedRows === 0) {
      throw new NotFoundException(`Task template with ID ${id} not found`);
    }
  }

  async createTaskFromTemplate(
    templateId: number,
    overrides: Partial<CreateTaskDto>,
    userId?: string,
    username?: string,
  ): Promise<TaskDto> {
    const template = await this.getTaskTemplateById(templateId);

    const now = new Date();
    const dueDate = overrides.due_date
      ? new Date(overrides.due_date)
      : new Date(
          now.getTime() +
            (template.default_due_offset_hours || 24) * 60 * 60 * 1000,
        );
    const startDate = overrides.start_date
      ? new Date(overrides.start_date)
      : new Date(
          now.getTime() +
            (template.default_start_offset_hours || 0) * 60 * 60 * 1000,
        );

    const createTaskDto: CreateTaskDto = {
      link_id: overrides.link_id || '',
      task_parent:
        overrides.task_parent ||
        template.task_parent ||
        TaskParent.INTERNAL_NAME,
      assigned_user_id: overrides.assigned_user_id || '',
      priority: overrides.priority || template.priority || TaskPriority.MEDIUM,
      description:
        overrides.description || template.task_description_template || '',
      category: overrides.category || template.category || TaskCategory.GENERAL,
      subcategory: overrides.subcategory || template.subcategory,
      name: overrides.name || template.task_name_template,
      tags: overrides.tags || template.default_tags,
      due_date: dueDate.toISOString(),
      start_date: startDate.toISOString(),
      engagement_status:
        overrides.engagement_status || template.default_engagement_status,
      auto_generated: overrides.auto_generated,
    };

    // Increment usage count
    await this.dataSource.query(
      'UPDATE task_templates SET usage_count = usage_count + 1 WHERE id = ?',
      [templateId],
    );

    return this.createTask(createTaskDto, userId, undefined, username);
  }

  private mapTaskTemplateToDto(template: any): TaskTemplateDto {
    return {
      id: template.id,
      name: template.name,
      description: template.description,
      task_parent: template.task_parent,
      priority: template.priority,
      category: template.category,
      subcategory: template.subcategory,
      task_description_template: template.task_description_template,
      task_name_template: template.task_name_template,
      default_tags: Array.isArray(template.default_tags)
        ? template.default_tags
        : template.default_tags
          ? JSON.parse(template.default_tags)
          : [],
      default_due_offset_hours: template.default_due_offset_hours,
      default_start_offset_hours: template.default_start_offset_hours,
      default_engagement_status: template.default_engagement_status,
      usage_count: template.usage_count,
      created_at: template.created_at,
      updated_at: template.updated_at,
    };
  }

  // ===============================
  // TASK VIEW METHODS
  // ===============================

  async createTaskView(
    createTaskViewDto: CreateTaskViewDto,
  ): Promise<TaskViewDto> {
    const now = new Date();
    const query = `
      INSERT INTO task_views (
        name, description, filters, default_sort_field, default_sort_order,
        page_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `;

    try {
      const result = await this.dataSource.query(query, [
        createTaskViewDto.name,
        createTaskViewDto.description || null,
        JSON.stringify(createTaskViewDto.filters),
        createTaskViewDto.default_sort_field || null,
        createTaskViewDto.default_sort_order || null,
        createTaskViewDto.page_id || null,
        now,
        now,
      ]);

      return this.getTaskViewById(result.insertId);
    } catch (error) {
      throw new BadRequestException(
        'Failed to create task view: ' + error.message,
      );
    }
  }

  async getAllTaskViews(pageId?: number): Promise<TaskViewsResponseDto> {
    let query = `
      SELECT v.*, COUNT(t.ID) as task_count
      FROM task_views v
      LEFT JOIN tasks t ON 1=1
    `;
    const params: any[] = [];

    if (pageId) {
      query += ' WHERE v.page_id = ?';
      params.push(pageId);
    }

    query += ' GROUP BY v.id ORDER BY v.name ASC';

    const result = await this.dataSource.query(query, params);

    return {
      views: result.map(this.mapTaskViewToDto),
      total: result.length,
    };
  }

  async getTaskViewById(id: number): Promise<TaskViewDto> {
    const query = `
      SELECT v.*, 0 as task_count
      FROM task_views v
      WHERE v.id = ?
    `;

    const result = await this.dataSource.query(query, [id]);

    if (!result || result.length === 0) {
      throw new NotFoundException(`Task view with ID ${id} not found`);
    }

    return this.mapTaskViewToDto(result[0]);
  }

  async updateTaskView(
    id: number,
    updateTaskViewDto: UpdateTaskViewDto,
  ): Promise<TaskViewDto> {
    await this.getTaskViewById(id); // Check if exists
    const now = new Date();

    const updateQuery = `
      UPDATE task_views 
      SET name = ?, description = ?, filters = ?, default_sort_field = ?,
          default_sort_order = ?, page_id = ?, updated_at = ?
      WHERE id = ?
    `;

    try {
      await this.dataSource.query(updateQuery, [
        updateTaskViewDto.name,
        updateTaskViewDto.description || null,
        JSON.stringify(updateTaskViewDto.filters),
        updateTaskViewDto.default_sort_field || null,
        updateTaskViewDto.default_sort_order || null,
        updateTaskViewDto.page_id || null,
        now,
        id,
      ]);

      return this.getTaskViewById(id);
    } catch (error) {
      throw new BadRequestException(
        'Failed to update task view: ' + error.message,
      );
    }
  }

  async deleteTaskView(id: number): Promise<void> {
    const result = await this.dataSource.query(
      'DELETE FROM task_views WHERE id = ?',
      [id],
    );

    if (result.affectedRows === 0) {
      throw new NotFoundException(`Task view with ID ${id} not found`);
    }
  }

  /**
   * Save As - Create a new view based on an existing one
   * Allows duplicating a view with modifications
   */
  async saveAsTaskView(sourceViewId: number, saveAsDto: any): Promise<any> {
    // Get the source view
    const sourceView = await this.getTaskViewById(sourceViewId);

    if (!sourceView) {
      throw new NotFoundException(
        `Source task view with ID ${sourceViewId} not found`,
      );
    }

    // Create new view with overrides from saveAsDto
    const newViewDto = {
      name: saveAsDto.name,
      description: saveAsDto.description || sourceView.description,
      filters: saveAsDto.filters || sourceView.filters,
      default_sort_field:
        saveAsDto.default_sort_field !== undefined
          ? saveAsDto.default_sort_field
          : sourceView.default_sort_field,
      default_sort_order:
        saveAsDto.default_sort_order !== undefined
          ? saveAsDto.default_sort_order
          : sourceView.default_sort_order,
      page_id:
        saveAsDto.page_id !== undefined
          ? saveAsDto.page_id
          : sourceView.page_id,
    };

    // Create the new view
    return this.createTaskView(newViewDto);
  }

  async getTasksByView(
    viewId: number,
    additionalFilters?: FindTasksDto,
  ): Promise<TasksResponseDto> {
    const view = await this.getTaskViewById(viewId);

    // For multi-value filters (in/not_in), we need to build custom SQL
    // Let's store them separately and handle them in the query
    const multiValueFilters: any[] = [];
    const viewFilters: FindTasksDto = {};

    for (const filter of view.filters) {
      const isArrayValue = Array.isArray(filter.value);

      switch (filter.field) {
        case 'subcategory':
          if (filter.operator === 'in' && isArrayValue) {
            multiValueFilters.push({
              field: 'subcategory',
              operator: 'in',
              values: filter.value,
            });
          } else if (filter.operator === 'not_in' && isArrayValue) {
            multiValueFilters.push({
              field: 'subcategory',
              operator: 'not_in',
              values: filter.value,
            });
          } else if (filter.operator === 'equals') {
            viewFilters.subcategory = filter.value;
          }
          break;
        case 'status':
          if (filter.operator === 'in' && isArrayValue) {
            multiValueFilters.push({
              field: 'status',
              operator: 'in',
              values: filter.value,
            });
          } else if (filter.operator === 'not_in' && isArrayValue) {
            multiValueFilters.push({
              field: 'status',
              operator: 'not_in',
              values: filter.value,
            });
          } else if (filter.operator === 'not_equals') {
            multiValueFilters.push({
              field: 'status',
              operator: 'not_equals',
              value: filter.value,
            });
          } else if (filter.operator === 'equals') {
            viewFilters.status = filter.value;
          }
          break;
        case 'engagement_status':
          if (filter.operator === 'in' && isArrayValue) {
            multiValueFilters.push({
              field: 'engagement_status',
              operator: 'in',
              values: filter.value,
            });
          } else if (filter.operator === 'not_in' && isArrayValue) {
            multiValueFilters.push({
              field: 'engagement_status',
              operator: 'not_in',
              values: filter.value,
            });
          } else if (filter.operator === 'equals') {
            viewFilters.engagement_status = filter.value;
          }
          break;
        case 'category':
          if (filter.operator === 'in' && isArrayValue) {
            multiValueFilters.push({
              field: 'category',
              operator: 'in',
              values: filter.value,
            });
          } else if (filter.operator === 'not_in' && isArrayValue) {
            multiValueFilters.push({
              field: 'category',
              operator: 'not_in',
              values: filter.value,
            });
          } else if (filter.operator === 'equals') {
            viewFilters.category = filter.value;
          }
          break;
        case 'tags':
          if (filter.operator === 'contains') {
            viewFilters.tags = filter.value;
          }
          break;
        case 'priority':
          if (filter.operator === 'in' && isArrayValue) {
            multiValueFilters.push({
              field: 'priority',
              operator: 'in',
              values: filter.value,
            });
          } else if (filter.operator === 'equals') {
            viewFilters.priority = filter.value;
          }
          break;
      }
    }

    // If we have multi-value filters, we need to use custom query
    if (multiValueFilters.length > 0) {
      return this.findTasksWithMultiValueFilters(
        viewFilters,
        multiValueFilters,
        additionalFilters,
        view,
      );
    }

    // Merge with additional filters
    const finalFilters = { ...viewFilters, ...additionalFilters };

    // Apply default sorting from view
    if (view.default_sort_field && !finalFilters.sort_by) {
      finalFilters.sort_by = view.default_sort_field;
    }
    if (view.default_sort_order && !finalFilters.sort_order) {
      finalFilters.sort_order = view.default_sort_order;
    }

    return this.findTasks(finalFilters);
  }

  /**
   * Find tasks with multi-value filters (IN/NOT IN operators)
   * This extends the regular findTasks to support array-based filters
   */
  private async findTasksWithMultiValueFilters(
    baseFilters: FindTasksDto,
    multiValueFilters: any[],
    additionalFilters?: FindTasksDto,
    view?: any,
  ): Promise<TasksResponseDto> {
    // Merge all filters
    const finalFilters = { ...baseFilters, ...additionalFilters };

    // Build base query
    let query = `
      SELECT t.*, 
        u.username as assigned_user_name,
        COUNT(c.id) as comment_count
      FROM tasks t
      LEFT JOIN users u ON t.assigned_user_id = u._id
      LEFT JOIN task_comments c ON t.ID = c.task_id
    `;

    const whereClauses: string[] = [];
    const params: any[] = [];

    // Apply multi-value filters
    for (const mvFilter of multiValueFilters) {
      if (
        mvFilter.operator === 'in' &&
        mvFilter.values &&
        mvFilter.values.length > 0
      ) {
        const placeholders = mvFilter.values.map(() => '?').join(', ');
        whereClauses.push(`t.${mvFilter.field} IN (${placeholders})`);
        params.push(...mvFilter.values);
      } else if (
        mvFilter.operator === 'not_in' &&
        mvFilter.values &&
        mvFilter.values.length > 0
      ) {
        const placeholders = mvFilter.values.map(() => '?').join(', ');
        whereClauses.push(`t.${mvFilter.field} NOT IN (${placeholders})`);
        params.push(...mvFilter.values);
      } else if (mvFilter.operator === 'not_equals' && mvFilter.value) {
        whereClauses.push(`t.${mvFilter.field} != ?`);
        params.push(mvFilter.value);
      }
    }

    // Apply regular filters from FindTasksDto
    if (finalFilters.subcategory) {
      whereClauses.push('t.subcategory = ?');
      params.push(finalFilters.subcategory);
    }
    if (finalFilters.category) {
      whereClauses.push('t.category = ?');
      params.push(finalFilters.category);
    }
    if (finalFilters.status) {
      whereClauses.push('t.status = ?');
      params.push(finalFilters.status);
    }
    if (finalFilters.engagement_status) {
      whereClauses.push('t.engagement_status = ?');
      params.push(finalFilters.engagement_status);
    }
    if (finalFilters.priority) {
      whereClauses.push('t.priority = ?');
      params.push(finalFilters.priority);
    }
    if (finalFilters.assigned_user_id) {
      whereClauses.push('t.assigned_user_id = ?');
      params.push(finalFilters.assigned_user_id);
    }
    if (finalFilters.task_parent) {
      whereClauses.push('t.task_parent = ?');
      params.push(finalFilters.task_parent);
    }
    if (finalFilters.link_id) {
      whereClauses.push('t.link_id = ?');
      params.push(finalFilters.link_id);
    }

    // Add filter for hide_if_not_active tasks
    whereClauses.push(
      `(
        t.hide_if_not_active = 0 
        OR t.task_parent != 'reservation'
        OR (
          t.task_parent = 'reservation' 
          AND EXISTS (
            SELECT 1 FROM reservations 
            WHERE reservations.reservation_id = t.link_id 
            AND reservations.reservation_status = 'active'
          )
        )
      )`,
    );

    // Add WHERE clause
    if (whereClauses.length > 0) {
      query += ' WHERE ' + whereClauses.join(' AND ');
    }

    // Add GROUP BY
    query += ' GROUP BY t.ID';

    // Apply sorting
    const sortBy =
      finalFilters.sort_by || view?.default_sort_field || 'created_at';
    const sortOrder =
      finalFilters.sort_order || view?.default_sort_order || 'DESC';
    query += ` ORDER BY t.${sortBy} ${sortOrder}`;

    // Apply pagination
    const page = finalFilters.page || 1;
    const limit = finalFilters.limit || 50;
    const offset = (page - 1) * limit;
    query += ` LIMIT ${limit} OFFSET ${offset}`;

    // Execute query
    const tasks = await this.dataSource.query(query, params);

    // Get total count
    let countQuery = `SELECT COUNT(DISTINCT t.ID) as total FROM tasks t`;
    if (whereClauses.length > 0) {
      countQuery += ' WHERE ' + whereClauses.join(' AND ');
    }
    const [{ total }] = await this.dataSource.query(countQuery, params);

    const totalCount = parseInt(total, 10);
    const totalPages = Math.ceil(totalCount / limit);

    return {
      tasks: tasks.map(this.mapTaskToDto),
      total: totalCount,
      page,
      limit,
      totalPages,
      hasNext: page < totalPages,
      hasPrev: page > 1,
    };
  }

  private mapTaskViewToDto(view: any): TaskViewDto {
    return {
      id: view.id,
      name: view.name,
      description: view.description,
      filters: Array.isArray(view.filters)
        ? view.filters
        : view.filters
          ? JSON.parse(view.filters)
          : [],
      default_sort_field: view.default_sort_field,
      default_sort_order: view.default_sort_order,
      page_id: view.page_id,
      task_count: view.task_count || 0,
      created_at: view.created_at,
      updated_at: view.updated_at,
    };
  }

  // ===============================
  // TASK PAGE METHODS
  // ===============================

  async createTaskPage(
    createTaskPageDto: CreateTaskPageDto,
  ): Promise<TaskPageDto> {
    const now = new Date();
    const query = `
      INSERT INTO task_pages (
        name, description, icon, color, default_view_id, display_order,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `;

    try {
      const result = await this.dataSource.query(query, [
        createTaskPageDto.name,
        createTaskPageDto.description || null,
        createTaskPageDto.icon || null,
        createTaskPageDto.color || null,
        createTaskPageDto.default_view_id || null,
        createTaskPageDto.display_order || 0,
        now,
        now,
      ]);

      return this.getTaskPageById(result.insertId);
    } catch (error) {
      throw new BadRequestException(
        'Failed to create task page: ' + error.message,
      );
    }
  }

  async getAllTaskPages(): Promise<TaskPagesResponseDto> {
    const query = `
      SELECT p.*, 
             COUNT(DISTINCT v.id) as view_count,
             0 as total_task_count
      FROM task_pages p
      LEFT JOIN task_views v ON p.id = v.page_id
      GROUP BY p.id
      ORDER BY p.display_order ASC, p.name ASC
    `;

    const result = await this.dataSource.query(query);

    return {
      pages: result.map(this.mapTaskPageToDto),
      total: result.length,
    };
  }

  async getTaskPageById(
    id: number,
    includeViews: boolean = false,
  ): Promise<TaskPageDto> {
    const query = `
      SELECT p.*, 0 as total_task_count
      FROM task_pages p
      WHERE p.id = ?
    `;

    const result = await this.dataSource.query(query, [id]);

    if (!result || result.length === 0) {
      throw new NotFoundException(`Task page with ID ${id} not found`);
    }

    const page = this.mapTaskPageToDto(result[0]);

    if (includeViews) {
      const viewsResponse = await this.getAllTaskViews(id);
      page.views = viewsResponse.views;
    }

    return page;
  }

  async updateTaskPage(
    id: number,
    updateTaskPageDto: UpdateTaskPageDto,
  ): Promise<TaskPageDto> {
    await this.getTaskPageById(id); // Check if exists
    const now = new Date();

    const updateQuery = `
      UPDATE task_pages 
      SET name = ?, description = ?, icon = ?, color = ?,
          default_view_id = ?, display_order = ?, updated_at = ?
      WHERE id = ?
    `;

    try {
      await this.dataSource.query(updateQuery, [
        updateTaskPageDto.name,
        updateTaskPageDto.description || null,
        updateTaskPageDto.icon || null,
        updateTaskPageDto.color || null,
        updateTaskPageDto.default_view_id || null,
        updateTaskPageDto.display_order || 0,
        now,
        id,
      ]);

      return this.getTaskPageById(id);
    } catch (error) {
      throw new BadRequestException(
        'Failed to update task page: ' + error.message,
      );
    }
  }

  async deleteTaskPage(id: number): Promise<void> {
    // Check if page has views
    const viewsResponse = await this.getAllTaskViews(id);
    if (viewsResponse.total > 0) {
      throw new BadRequestException(
        `Cannot delete page as it has ${viewsResponse.total} associated view(s). Please delete or reassign the views first.`,
      );
    }

    const result = await this.dataSource.query(
      'DELETE FROM task_pages WHERE id = ?',
      [id],
    );

    if (result.affectedRows === 0) {
      throw new NotFoundException(`Task page with ID ${id} not found`);
    }
  }

  private mapTaskPageToDto(page: any): TaskPageDto {
    return {
      id: page.id,
      name: page.name,
      description: page.description,
      icon: page.icon,
      color: page.color,
      default_view_id: page.default_view_id,
      display_order: page.display_order,
      total_task_count: page.total_task_count || 0,
      created_at: page.created_at,
      updated_at: page.updated_at,
    };
  }

  // ===============================
  // UPDATED OPTIONS METHOD
  // ===============================

  private async getSubcategoryOptionsUpdated(): Promise<
    SubcategoryOptionDto[]
  > {
    const query = `
      SELECT 
        subcategory as value,
        subcategory as label,
        COUNT(*) as count
      FROM tasks
      WHERE subcategory IS NOT NULL AND subcategory != ''
      GROUP BY subcategory
      ORDER BY count DESC, subcategory ASC
    `;

    const result = await this.dataSource.query(query);
    return result.map((row: any) => ({
      value: row.value,
      label: row.label,
      count: row.count,
    }));
  }

  /**
   * Daily cron job to update embeddings for tasks that have been modified
   * since their last embedding calculation
   */
  @Cron(CronExpression.EVERY_DAY_AT_2AM, {
    name: 'Task Embeddings Update',
    timeZone: 'UTC',
  })
  async updateTaskEmbeddingsCron(): Promise<void> {
    this.logger.log('🔄 Starting daily task embeddings update cron job');

    try {
      // Find tasks where updated_at > embeddings_updated_at OR embeddings_updated_at IS NULL
      const query = `
        SELECT ID, name, description 
        FROM tasks 
        WHERE (embeddings_updated_at IS NULL OR updated_at > embeddings_updated_at)
        ORDER BY updated_at DESC
      `;

      const tasksNeedingUpdate = await this.dataSource.query(query);

      if (tasksNeedingUpdate.length === 0) {
        this.logger.log('✅ No tasks need embedding updates');
        return;
      }

      this.logger.log(
        `📊 Found ${tasksNeedingUpdate.length} tasks needing embedding updates`,
      );

      let successCount = 0;
      let failureCount = 0;

      // Process tasks in batches to avoid overwhelming the external API
      const batchSize = 10;
      for (let i = 0; i < tasksNeedingUpdate.length; i += batchSize) {
        const batch = tasksNeedingUpdate.slice(i, i + batchSize);

        // Process batch concurrently but with a reasonable limit
        const batchPromises = batch.map(async (task) => {
          try {
            await this.updateTaskEmbeddings(task.ID);
            successCount++;
            this.logger.debug(
              `✅ Updated embeddings for task ${task.ID}: ${task.name || task.description?.substring(0, 50) + '...'}`,
            );
          } catch (error) {
            failureCount++;
            this.logger.error(
              `❌ Failed to update embeddings for task ${task.ID}:`,
              error.message,
            );
          }
        });

        await Promise.all(batchPromises);

        // Add a small delay between batches to be respectful to the external API
        if (i + batchSize < tasksNeedingUpdate.length) {
          await new Promise((resolve) => setTimeout(resolve, 1000)); // 1 second delay
        }
      }

      this.logger.log(
        `🎯 Embedding update completed: ${successCount} successful, ${failureCount} failed`,
      );
    } catch (error) {
      this.logger.error('❌ Error in task embeddings update cron job:', error);
    }
  }
}
