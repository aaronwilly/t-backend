import {
  Injectable,
  NotFoundException,
  Logger,
  BadRequestException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Expo, ExpoPushMessage, ExpoPushTicket } from 'expo-server-sdk';
import { FcmToken } from './entities/fcm-token.entity';
import { NotificationPreference } from './entities/notification-preference.entity';
import { RegisterTokenDto } from './dto/register-token.dto';
import { NotificationQueryDto } from './dto/notification-query.dto';
import { SendNotificationDto } from './dto/send-notification.dto';
import {
  PushNotification,
  NotificationType,
} from './entities/notification.entity';
import { UpdatePreferencesDto } from './dto';

@Injectable()
export class MobileNotificationsService implements OnModuleInit {
  private readonly logger = new Logger(MobileNotificationsService.name);
  private expo: Expo;

  constructor(
    @InjectRepository(FcmToken)
    private fcmTokenRepository: Repository<FcmToken>,
    @InjectRepository(PushNotification)
    private notificationRepository: Repository<PushNotification>,
    @InjectRepository(NotificationPreference)
    private preferenceRepository: Repository<NotificationPreference>,
  ) {
    // Initialize Expo SDK client
    this.expo = new Expo();
  }

  async onModuleInit() {
    this.logger.log('MobileNotificationsService initialized');
    //   const token = 'ExponentPushToken[UM-AZlJnBaxGDz9r6vfYYO]'
    //   await this.sendPushToDevice(token, 'Test', 'Test', {
    //     test: 'test'
    //   });
  }

  // ==================== FCM Token Management ====================

  async registerToken(
    userId: string,
    registerDto: RegisterTokenDto,
  ): Promise<FcmToken> {
    this.logger.log(`Registering token for user ${userId}`);

    // Validate token format
    if (!Expo.isExpoPushToken(registerDto.token)) {
      throw new BadRequestException(
        `Push token ${registerDto.token} is not a valid Expo push token`,
      );
    }

    // Check if token already exists for this user
    let token = await this.fcmTokenRepository.findOne({
      where: { token: registerDto.token },
    });

    if (token) {
      // Update existing token
      token.user_id = userId;
      token.platform = registerDto.platform;
      token.device_id = registerDto.deviceId;
      token.device_name = registerDto.deviceName;
      token.os_version = registerDto.osVersion;
      token.app_version = registerDto.appVersion;
      token.is_active = true;
      token.last_used_at = new Date();
    } else {
      // Create new token
      token = this.fcmTokenRepository.create({
        user_id: userId,
        token: registerDto.token,
        platform: registerDto.platform,
        device_id: registerDto.deviceId,
        device_name: registerDto.deviceName,
        os_version: registerDto.osVersion,
        app_version: registerDto.appVersion,
        is_active: true,
        last_used_at: new Date(),
      });
    }

    return await this.fcmTokenRepository.save(token);
  }

  async unregisterToken(userId: string, token: string): Promise<void> {
    this.logger.log(`Unregistering token for user ${userId}`);

    await this.fcmTokenRepository.update(
      { user_id: userId, token },
      { is_active: false },
    );
  }

  async getUserTokens(userId: string): Promise<FcmToken[]> {
    return await this.fcmTokenRepository.find({
      where: { user_id: userId, is_active: true },
    });
  }

  // ==================== Notification Management ====================

  async getNotifications(
    userId: string,
    query: NotificationQueryDto,
  ): Promise<{
    data: PushNotification[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const { page = 1, limit = 20, type, read } = query;
    const skip = (page - 1) * limit;

    const queryBuilder = this.notificationRepository
      .createQueryBuilder('notification')
      .where('notification.user_id = :userId', { userId })
      .orderBy('notification.created_at', 'DESC');

    if (type) {
      queryBuilder.andWhere('notification.type = :type', { type });
    }

    if (read !== undefined) {
      queryBuilder.andWhere('notification.read = :read', { read });
    }

    const [data, total] = await queryBuilder
      .skip(skip)
      .take(limit)
      .getManyAndCount();

    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getNotificationById(
    userId: string,
    notificationId: number,
  ): Promise<PushNotification> {
    const notification = await this.notificationRepository.findOne({
      where: { id: notificationId, user_id: userId },
    });

    if (!notification) {
      throw new NotFoundException('Notification not found');
    }

    return notification;
  }

  async markAsRead(
    userId: string,
    notificationId: number,
  ): Promise<PushNotification> {
    const notification = await this.getNotificationById(userId, notificationId);

    notification.read = true;
    notification.read_at = new Date();

    return await this.notificationRepository.save(notification);
  }

  async markAllAsRead(userId: string): Promise<{ affected: number }> {
    const result = await this.notificationRepository.update(
      { user_id: userId, read: false },
      { read: true, read_at: new Date() },
    );

    return { affected: result.affected || 0 };
  }

  async deleteNotification(
    userId: string,
    notificationId: number,
  ): Promise<void> {
    const notification = await this.getNotificationById(userId, notificationId);
    await this.notificationRepository.remove(notification);
  }

  async clearAllNotifications(userId: string): Promise<{ affected: number }> {
    const result = await this.notificationRepository.delete({
      user_id: userId,
    });

    return { affected: result.affected || 0 };
  }

  async getUnreadCount(userId: string): Promise<number> {
    return await this.notificationRepository.count({
      where: { user_id: userId, read: false },
    });
  }

  // ==================== Push Notification Sending ====================

  async sendNotification(sendDto: SendNotificationDto): Promise<{
    success: boolean;
    tickets: ExpoPushTicket[];
    savedNotifications: PushNotification[];
  }> {
    const userIds = Array.isArray(sendDto.userId)
      ? sendDto.userId
      : [sendDto.userId];

    const tickets: ExpoPushTicket[] = [];
    const savedNotifications: PushNotification[] = [];

    for (const userId of userIds) {
      // Check user preferences
      const canSend = await this.shouldSendNotification(userId, sendDto.type);
      if (!canSend) {
        this.logger.log(
          `Skipping notification for user ${userId} due to preferences`,
        );
        continue;
      }

      // Save notification to database
      const notification = await this.saveNotification(userId, sendDto);
      savedNotifications.push(notification);

      // Get user's active tokens
      const tokens = await this.getUserTokens(userId);

      if (tokens.length === 0) {
        this.logger.log(`No active tokens found for user ${userId}`);
        continue;
      }

      // Send push notification to all user's devices
      for (const tokenRecord of tokens) {
        try {
          const ticket = await this.sendPushToDevice(
            tokenRecord.token,
            sendDto.title,
            sendDto.body,
            sendDto.data,
          );

          tickets.push(ticket);

          // Update notification with push status
          notification.sent_push = true;
          notification.push_receipt = JSON.stringify(ticket);
          await this.notificationRepository.save(notification);

          // Update token last used
          tokenRecord.last_used_at = new Date();
          await this.fcmTokenRepository.save(tokenRecord);
        } catch (error) {
          this.logger.error(
            `Error sending push to token ${tokenRecord.token}:`,
            error,
          );

          // If token is invalid, deactivate it
          if (
            error.message &&
            (error.message.includes('DeviceNotRegistered') ||
              error.message.includes('InvalidCredentials'))
          ) {
            tokenRecord.is_active = false;
            await this.fcmTokenRepository.save(tokenRecord);
          }
        }
      }
    }

    return {
      success: true,
      tickets,
      savedNotifications,
    };
  }

  private async sendPushToDevice(
    pushToken: string,
    title: string,
    body: string,
    data?: Record<string, any>,
  ): Promise<ExpoPushTicket> {
    // Validate token
    if (!Expo.isExpoPushToken(pushToken)) {
      throw new Error(`Push token ${pushToken} is not a valid Expo push token`);
    }

    // Construct message
    const message: ExpoPushMessage = {
      to: pushToken,
      sound: 'default',
      title,
      body,
      data: data || {},
      priority: 'high',
      badge: 1,
    };

    // Send push notification
    const ticketChunk = await this.expo.sendPushNotificationsAsync([message]);
    return ticketChunk[0];
  }

  private async saveNotification(
    userId: string,
    sendDto: SendNotificationDto,
  ): Promise<PushNotification> {
    const notification = this.notificationRepository.create({
      user_id: userId,
      title: sendDto.title,
      body: sendDto.body,
      type: sendDto.type,
      data: sendDto.data,
      read: false,
      sent_push: false,
    });

    return await this.notificationRepository.save(notification);
  }

  // ==================== Notification Preferences ====================

  async getPreferences(userId: string): Promise<NotificationPreference> {
    let preferences = await this.preferenceRepository.findOne({
      where: { user_id: userId },
    });

    if (!preferences) {
      // Create default preferences
      preferences = this.preferenceRepository.create({
        user_id: userId,
        task_assigned: true,
        task_updated: true,
        task_completed: true,
        comment_added: true,
        general: true,
        push_enabled: true,
        email_enabled: true,
      });
      await this.preferenceRepository.save(preferences);
    }

    return preferences;
  }

  async updatePreferences(
    userId: string,
    updateDto: UpdatePreferencesDto,
  ): Promise<NotificationPreference> {
    let preferences = await this.preferenceRepository.findOne({
      where: { user_id: userId },
    });

    if (!preferences) {
      preferences = this.preferenceRepository.create({ user_id: userId });
    }

    // Map camelCase to snake_case
    if (updateDto.taskAssigned !== undefined) {
      preferences.task_assigned = updateDto.taskAssigned;
    }
    if (updateDto.taskUpdated !== undefined) {
      preferences.task_updated = updateDto.taskUpdated;
    }
    if (updateDto.taskCompleted !== undefined) {
      preferences.task_completed = updateDto.taskCompleted;
    }
    if (updateDto.commentAdded !== undefined) {
      preferences.comment_added = updateDto.commentAdded;
    }
    if (updateDto.general !== undefined) {
      preferences.general = updateDto.general;
    }
    if (updateDto.pushEnabled !== undefined) {
      preferences.push_enabled = updateDto.pushEnabled;
    }
    if (updateDto.emailEnabled !== undefined) {
      preferences.email_enabled = updateDto.emailEnabled;
    }
    if (updateDto.quietHoursStart !== undefined) {
      preferences.quiet_hours_start = updateDto.quietHoursStart;
    }
    if (updateDto.quietHoursEnd !== undefined) {
      preferences.quiet_hours_end = updateDto.quietHoursEnd;
    }

    return await this.preferenceRepository.save(preferences);
  }

  private async shouldSendNotification(
    userId: string,
    type: NotificationType,
  ): Promise<boolean> {
    const preferences = await this.getPreferences(userId);

    // Check if push notifications are globally disabled
    if (!preferences.push_enabled) {
      return false;
    }

    // Check if we're in quiet hours
    if (this.isInQuietHours(preferences)) {
      return false;
    }

    // Check type-specific preferences
    switch (type) {
      case NotificationType.TASK_ASSIGNED:
        return preferences.task_assigned;
      case NotificationType.TASK_UPDATED:
        return preferences.task_updated;
      case NotificationType.TASK_COMPLETED:
        return preferences.task_completed;
      case NotificationType.COMMENT_ADDED:
        return preferences.comment_added;
      case NotificationType.GENERAL:
        return preferences.general;
      default:
        return true;
    }
  }

  private isInQuietHours(preferences: NotificationPreference): boolean {
    if (!preferences.quiet_hours_start || !preferences.quiet_hours_end) {
      return false;
    }

    const now = new Date();
    const currentTime = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;

    const start = preferences.quiet_hours_start;
    const end = preferences.quiet_hours_end;

    // Handle overnight quiet hours (e.g., 22:00 to 08:00)
    if (start > end) {
      return currentTime >= start || currentTime <= end;
    }

    // Normal quiet hours (e.g., 13:00 to 14:00)
    return currentTime >= start && currentTime <= end;
  }

  // ==================== Helper Methods for Task Events ====================

  async notifyTaskAssigned(
    userId: string,
    taskId: number,
    taskName: string,
  ): Promise<void> {
    await this.sendNotification({
      userId,
      title: 'Task Assigned',
      body: `${taskName} has been assigned to you`,
      type: NotificationType.TASK_ASSIGNED,
      data: {
        taskId: taskId.toString(),
        taskName,
      },
    });
  }

  async notifyTaskUpdated(
    userId: string,
    taskId: number,
    taskName: string,
    changes: string,
  ): Promise<void> {
    await this.sendNotification({
      userId,
      title: 'Task Updated',
      body: `${taskName}: ${changes}`,
      type: NotificationType.TASK_UPDATED,
      data: {
        taskId: taskId.toString(),
        taskName,
        changes,
      },
    });
  }

  async notifyTaskCompleted(
    userId: string,
    taskId: number,
    taskName: string,
  ): Promise<void> {
    await this.sendNotification({
      userId,
      title: 'Task Completed',
      body: `${taskName} has been completed`,
      type: NotificationType.TASK_COMPLETED,
      data: {
        taskId: taskId.toString(),
        taskName,
      },
    });
  }

  async notifyCommentAdded(
    userId: string,
    taskId: number,
    taskName: string,
    commenterName: string,
  ): Promise<void> {
    await this.sendNotification({
      userId,
      title: 'New Comment',
      body: `${commenterName} commented on ${taskName}`,
      type: NotificationType.COMMENT_ADDED,
      data: {
        taskId: taskId.toString(),
        taskName,
        commenterName,
      },
    });
  }
}
