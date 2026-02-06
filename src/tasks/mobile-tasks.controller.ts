import {
  Controller,
  Get,
  Patch,
  Delete,
  Query,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { JwtSimplifiedGuard } from '../reservation-history/auth/jwt-simplified.guard';
import { GetUser } from '../decorators/get-user.decorator';
import { MobileTasksService } from './mobile-tasks.service';
import {
  MobileTasksQueryDto,
  MobileTasksResponseDto,
  MobilePropertiesResponseDto,
  MobileCategoriesResponseDto,
  BulkUpdateStatusDto,
  BulkDeleteTasksDto,
  BulkOperationResponseDto,
  MobileErrorResponseDto,
} from './dto/mobile-tasks.dto';

@ApiTags('Mobile - Tasks')
@Controller('mobile/tasks')
@UseGuards(JwtSimplifiedGuard)
@ApiBearerAuth()
export class MobileTasksController {
  constructor(private readonly mobileTasksService: MobileTasksService) {}

  /**
   * API 1: GET Tasks List with all filters
   * Returns tasks assigned to the authenticated user
   */
  @Get()
  @ApiOperation({
    summary: 'Get tasks list with filters (Mobile)',
    description:
      'Returns tasks assigned to the authenticated user with optional filters for date, status, priority, category, and search',
  })
  @ApiQuery({
    name: 'search',
    required: false,
    description: 'Search in title and description',
  })
  @ApiQuery({
    name: 'propertyId',
    required: false,
    description: 'Filter by property ID',
  })
  @ApiQuery({
    name: 'multiunitId',
    required: false,
    description:
      'Filter by multiunit ID - shows all tasks within that multiunit',
  })
  @ApiQuery({
    name: 'dateFilter',
    required: false,
    enum: ['today', 'tomorrow', 'this_week', 'next_week', 'overdue'],
    description:
      'Filter tasks by date range. "overdue" shows tasks with due_date before today.',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['to_do', 'in_progress', 'in_review', 'done'],
  })
  @ApiQuery({
    name: 'priority',
    required: false,
    enum: ['low', 'medium', 'high', 'urgent'],
  })
  @ApiQuery({ name: 'category', required: false, description: 'Category name' })
  @ApiQuery({
    name: 'subcategory',
    required: false,
    description: 'Subcategory name',
  })
  @ApiResponse({
    status: 200,
    description: 'Tasks retrieved successfully',
    type: MobileTasksResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
    type: MobileErrorResponseDto,
  })
  async getTasks(
    @Query() query: MobileTasksQueryDto,
    @GetUser() user: any,
  ): Promise<MobileTasksResponseDto> {
    try {
      const userId = user._id?.toString() || user.id?.toString();
      const tasks = await this.mobileTasksService.getMobileTasks(userId, query);

      return {
        success: true,
        data: tasks,
      };
    } catch (error) {
      return {
        success: false,
        data: [],
      };
    }
  }

  /**
   * API 2: GET Properties List
   * Returns ALL available properties (for dropdown selection)
   */
  @Get('properties')
  @ApiOperation({
    summary: 'Get all properties list (Mobile)',
    description:
      'Returns all available properties including multiunit properties and apartment internal names (for dropdown selection)',
  })
  @ApiResponse({
    status: 200,
    description: 'Properties retrieved successfully',
    type: MobilePropertiesResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
    type: MobileErrorResponseDto,
  })
  async getProperties(
    @GetUser() user: any,
  ): Promise<MobilePropertiesResponseDto> {
    try {
      const userId = user._id?.toString() || user.id?.toString();
      const result = await this.mobileTasksService.getProperties(userId);

      return {
        success: true,
        data: result.properties,
        multiunits: result.multiunits,
      };
    } catch (error) {
      return {
        success: false,
        data: [],
        multiunits: [],
      };
    }
  }

  /**
   * API 3: GET Categories & Subcategories
   * Returns available categories and their subcategories
   */
  @Get('categories')
  @ApiOperation({
    summary: 'Get categories and subcategories (Mobile)',
    description:
      'Returns all available categories and their subcategories for task filtering',
  })
  @ApiResponse({
    status: 200,
    description: 'Categories retrieved successfully',
    type: MobileCategoriesResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
    type: MobileErrorResponseDto,
  })
  async getCategories(): Promise<MobileCategoriesResponseDto> {
    try {
      const categories = await this.mobileTasksService.getCategories();

      return {
        success: true,
        data: categories,
      };
    } catch (error) {
      return {
        success: false,
        data: [],
      };
    }
  }

  /**
   * API 4: PATCH Bulk Update Status
   * Updates status for multiple tasks at once
   */
  @Patch('bulk/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Bulk update task status (Mobile)',
    description:
      'Updates the status for multiple tasks at once. Only tasks assigned to the authenticated user can be updated.',
  })
  @ApiResponse({
    status: 200,
    description: 'Tasks updated successfully',
    type: BulkOperationResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Bad request',
    type: MobileErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
    type: MobileErrorResponseDto,
  })
  async bulkUpdateStatus(
    @Body() dto: BulkUpdateStatusDto,
    @GetUser() user: any,
  ): Promise<BulkOperationResponseDto> {
    try {
      const userId = user._id?.toString() || user.id?.toString();
      const result = await this.mobileTasksService.bulkUpdateStatus(
        dto,
        userId,
      );

      return {
        success: true,
        message: `${result.updatedCount} task(s) updated successfully`,
        data: {
          updatedCount: result.updatedCount,
        },
      };
    } catch (error) {
      return {
        success: false,
        message: error.message || 'Failed to update tasks',
        data: {
          updatedCount: 0,
        },
      };
    }
  }

  /**
   * API 5: DELETE Bulk Delete Tasks
   * Deletes multiple tasks at once
   */
  @Delete('bulk')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Bulk delete tasks (Mobile)',
    description:
      'Deletes multiple tasks at once. Only tasks assigned to the authenticated user can be deleted.',
  })
  @ApiResponse({
    status: 200,
    description: 'Tasks deleted successfully',
    type: BulkOperationResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Bad request',
    type: MobileErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized',
    type: MobileErrorResponseDto,
  })
  async bulkDeleteTasks(
    @Body() dto: BulkDeleteTasksDto,
    @GetUser() user: any,
  ): Promise<BulkOperationResponseDto> {
    try {
      const userId = user._id?.toString() || user.id?.toString();
      const result = await this.mobileTasksService.bulkDeleteTasks(dto, userId);

      return {
        success: true,
        message: `${result.deletedCount} task(s) deleted successfully`,
        data: {
          deletedCount: result.deletedCount,
        },
      };
    } catch (error) {
      return {
        success: false,
        message: error.message || 'Failed to delete tasks',
        data: {
          deletedCount: 0,
        },
      };
    }
  }
}
