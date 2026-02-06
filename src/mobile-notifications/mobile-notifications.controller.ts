import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
  ParseIntPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiQuery,
  ApiBearerAuth,
  getSchemaPath,
} from '@nestjs/swagger';
import { MobileNotificationsService } from './mobile-notifications.service';
import {
  RegisterTokenDto,
  UnregisterTokenDto,
  SendNotificationDto,
  NotificationQueryDto,
  UpdatePreferencesDto,
} from './dto';
import { PushNotification, NotificationPreference } from './entities';
import { JwtSimplifiedGuard } from '../reservation-history/auth/jwt-simplified.guard';
import { GetUser } from '../decorators/get-user.decorator';

@ApiTags('Mobile Notifications')
@Controller('mobile-notifications')
@UseGuards(JwtSimplifiedGuard)
@ApiBearerAuth()
export class MobileNotificationsController {
  constructor(
    private readonly mobileNotificationsService: MobileNotificationsService,
  ) {}

  // ==================== FCM Token Management ====================

  @Post('register-token')
  @ApiOperation({ summary: 'Register FCM/Expo push token for user' })
  @ApiResponse({
    status: 201,
    description: 'Token registered successfully',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        message: { type: 'string', example: 'Token registered successfully' },
        token: {
          type: 'object',
          properties: {
            id: { type: 'number' },
            user_id: { type: 'string' },
            token: { type: 'string' },
            platform: { type: 'string' },
            device_name: { type: 'string' },
          },
        },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Invalid token format' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async registerToken(
    @Body() registerDto: RegisterTokenDto,
    @GetUser() user: any,
  ) {
    const userId = user?._id?.toString() || user?.id?.toString();
    const token = await this.mobileNotificationsService.registerToken(
      userId,
      registerDto,
    );

    return {
      success: true,
      message: 'Token registered successfully',
      token,
    };
  }

  @Post('unregister-token')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Unregister FCM/Expo push token' })
  @ApiResponse({
    status: 200,
    description: 'Token unregistered successfully',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        message: {
          type: 'string',
          example: 'Token unregistered successfully',
        },
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async unregisterToken(
    @Body() unregisterDto: { token: string },
    @GetUser() user: any,
  ) {
    const userId = user?._id?.toString() || user?.id?.toString();
    await this.mobileNotificationsService.unregisterToken(
      userId,
      unregisterDto.token,
    );

    return {
      success: true,
      message: 'Token unregistered successfully',
    };
  }

  // ==================== Notification History ====================

  @Get()
  @ApiOperation({ summary: 'Get notification history for user' })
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
    example: 20,
  })
  @ApiQuery({
    name: 'type',
    required: false,
    description: 'Filter by notification type',
    enum: [
      'task_assigned',
      'task_updated',
      'task_completed',
      'comment_added',
      'general',
    ],
  })
  @ApiQuery({
    name: 'read',
    required: false,
    description: 'Filter by read status',
    type: Boolean,
  })
  @ApiResponse({
    status: 200,
    description: 'Notifications retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        data: {
          type: 'array',
          items: { $ref: getSchemaPath(PushNotification) },
        },
        total: { type: 'number' },
        page: { type: 'number' },
        limit: { type: 'number' },
        totalPages: { type: 'number' },
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getNotifications(
    @Query() query: NotificationQueryDto,
    @GetUser() user: any,
  ) {
    const userId = user?._id?.toString() || user?.id?.toString();
    return await this.mobileNotificationsService.getNotifications(
      userId,
      query,
    );
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Get unread notification count' })
  @ApiResponse({
    status: 200,
    description: 'Unread count retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        count: { type: 'number', example: 5 },
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getUnreadCount(@GetUser() user: any) {
    const userId = user?._id?.toString() || user?.id?.toString();
    const count = await this.mobileNotificationsService.getUnreadCount(userId);

    return { count };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get single notification by ID' })
  @ApiParam({ name: 'id', description: 'Notification ID' })
  @ApiResponse({
    status: 200,
    description: 'Notification retrieved successfully',
    type: PushNotification,
  })
  @ApiResponse({ status: 404, description: 'Notification not found' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getNotificationById(
    @Param('id', ParseIntPipe) id: number,
    @GetUser() user: any,
  ) {
    const userId = user?._id?.toString() || user?.id?.toString();
    return await this.mobileNotificationsService.getNotificationById(
      userId,
      id,
    );
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark notification as read' })
  @ApiParam({ name: 'id', description: 'Notification ID' })
  @ApiResponse({
    status: 200,
    description: 'Notification marked as read',
    type: PushNotification,
  })
  @ApiResponse({ status: 404, description: 'Notification not found' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async markAsRead(
    @Param('id', ParseIntPipe) id: number,
    @GetUser() user: any,
  ) {
    const userId = user?._id?.toString() || user?.id?.toString();
    return await this.mobileNotificationsService.markAsRead(userId, id);
  }

  @Patch('read-all')
  @ApiOperation({ summary: 'Mark all notifications as read' })
  @ApiResponse({
    status: 200,
    description: 'All notifications marked as read',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        affected: { type: 'number', example: 10 },
        message: {
          type: 'string',
          example: 'All notifications marked as read',
        },
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async markAllAsRead(@GetUser() user: any) {
    const userId = user?._id?.toString() || user?.id?.toString();
    const result = await this.mobileNotificationsService.markAllAsRead(userId);

    return {
      success: true,
      affected: result.affected,
      message: 'All notifications marked as read',
    };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete notification' })
  @ApiParam({ name: 'id', description: 'Notification ID' })
  @ApiResponse({
    status: 204,
    description: 'Notification deleted successfully',
  })
  @ApiResponse({ status: 404, description: 'Notification not found' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async deleteNotification(
    @Param('id', ParseIntPipe) id: number,
    @GetUser() user: any,
  ) {
    const userId = user?._id?.toString() || user?.id?.toString();
    await this.mobileNotificationsService.deleteNotification(userId, id);
  }

  @Delete('clear-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Clear all notifications for user' })
  @ApiResponse({
    status: 200,
    description: 'All notifications cleared',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        affected: { type: 'number', example: 25 },
        message: { type: 'string', example: 'All notifications cleared' },
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async clearAllNotifications(@GetUser() user: any) {
    const userId = user?._id?.toString() || user?.id?.toString();
    const result =
      await this.mobileNotificationsService.clearAllNotifications(userId);

    return {
      success: true,
      affected: result.affected,
      message: 'All notifications cleared',
    };
  }

  // ==================== Notification Preferences ====================

  @Get('preferences/me')
  @ApiOperation({ summary: 'Get notification preferences for current user' })
  @ApiResponse({
    status: 200,
    description: 'Preferences retrieved successfully',
    type: NotificationPreference,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getPreferences(@GetUser() user: any) {
    const userId = user?._id?.toString() || user?.id?.toString();
    return await this.mobileNotificationsService.getPreferences(userId);
  }

  @Patch('preferences')
  @ApiOperation({ summary: 'Update notification preferences' })
  @ApiResponse({
    status: 200,
    description: 'Preferences updated successfully',
    type: NotificationPreference,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async updatePreferences(
    @Body() updateDto: UpdatePreferencesDto,
    @GetUser() user: any,
  ) {
    const userId = user?._id?.toString() || user?.id?.toString();
    return await this.mobileNotificationsService.updatePreferences(
      userId,
      updateDto,
    );
  }

  // ==================== Send Notification (Admin/System) ====================

  @Post('send')
  @ApiOperation({
    summary: 'Send push notification to user(s)',
    description: 'Admin/System endpoint to send push notifications',
  })
  @ApiResponse({
    status: 201,
    description: 'Notification sent successfully',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        tickets: { type: 'array', items: { type: 'object' } },
        savedNotifications: { type: 'array', items: { type: 'object' } },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async sendNotification(@Body() sendDto: SendNotificationDto) {
    return await this.mobileNotificationsService.sendNotification(sendDto);
  }
}
