import {
  Controller,
  Post,
  Param,
  UseGuards,
  BadRequestException,
  NotFoundException,
  Get,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
} from '@nestjs/swagger';
import { TaskNotificationService } from '../services/task-notification.service';
import { JwtSimplifiedGuard } from 'src/reservation-history/auth/jwt-simplified.guard';

/**
 * Controller for task notification management
 */
@ApiTags('Task Notifications')
@Controller('tasks')
@UseGuards(JwtSimplifiedGuard)
@ApiBearerAuth()
export class TaskNotificationsController {
  constructor(
    private readonly taskNotificationService: TaskNotificationService,
  ) {}

  /**
   * Manually resend notifications for a task
   * Sends personal Slack DM + push notification to assigned user
   * Sends to #issue-and-claims-tracking if task has guest-issue or guest-claim tag
   *
   * POST /tasks/:id/resend-notification
   */
  @Post(':id/resend-notification')
  @ApiOperation({ summary: 'Resend task notifications' })
  @ApiParam({ name: 'id', description: 'Task ID', type: 'number' })
  @ApiResponse({
    status: 200,
    description: 'Notifications sent successfully',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        message: { type: 'string' },
        taskId: { type: 'number' },
        thread_ts: { type: 'string', nullable: true },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Invalid task ID' })
  @ApiResponse({ status: 404, description: 'Task not found' })
  async resendNotifications(@Param('id') id: string) {
    const taskId = parseInt(id, 10);
    if (isNaN(taskId)) {
      throw new BadRequestException('Invalid task ID');
    }

    try {
      const result =
        await this.taskNotificationService.resendTaskNotifications(taskId);

      if (!result.success) {
        // Check if task exists first
        throw new NotFoundException(`Task with ID ${taskId} not found`);
      }

      return {
        success: true,
        message: 'Notifications sent successfully',
        taskId,
        thread_ts: result.thread_ts || null,
      };
    } catch (error) {
      // Re-throw NestJS exceptions as-is
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }
      // Wrap other errors
      throw new BadRequestException(
        error?.message || 'Failed to send notifications',
      );
    }
  }

  /**
   * Get Slack thread URL for a task
   * Returns the Slack thread link if task was posted to channel
   *
   * GET /tasks/:id/slack-thread
   */
  @Get(':id/slack-thread')
  @ApiOperation({ summary: 'Get Slack thread URL for task' })
  @ApiParam({ name: 'id', description: 'Task ID', type: 'number' })
  @ApiResponse({
    status: 200,
    description: 'Slack thread URL',
    schema: {
      type: 'object',
      properties: {
        taskId: { type: 'number' },
        threadUrl: { type: 'string', nullable: true },
        hasThread: { type: 'boolean' },
      },
    },
  })
  async getSlackThread(@Param('id') id: string) {
    const taskId = parseInt(id, 10);
    if (isNaN(taskId)) {
      throw new BadRequestException('Invalid task ID');
    }

    const threadUrl =
      await this.taskNotificationService.getSlackThreadUrl(taskId);

    return {
      taskId,
      threadUrl,
      hasThread: threadUrl !== null,
    };
  }
}
