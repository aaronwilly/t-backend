import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { WebClient } from '@slack/web-api';
import { User, UserDocument } from 'src/users/schemas/user.schema';
import { MobileNotificationsService } from 'src/mobile-notifications/mobile-notifications.service';
import { keys } from 'src/configs/keys';

interface TaskData {
  ID: number;
  name?: string;
  description?: string;
  task_parent: string;
  link_id?: string;
  assigned_user_id?: string;
  priority: string;
  status: string;
  due_date?: Date;
  tags?: string; // JSON string
  slack_thread_ts?: string; // Slack thread timestamp
}

/**
 * Service for sending task notifications
 * Handles Slack DM, push notifications, and channel notifications
 */
@Injectable()
export class TaskNotificationService {
  private readonly logger = new Logger(TaskNotificationService.name);
  private slackClient: WebClient;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectModel(User.name, 'listings')
    private readonly userModel: Model<UserDocument>,
    private readonly mobileNotificationsService: MobileNotificationsService,
  ) {
    this.slackClient = new WebClient(keys.slackBotToken);
  }

  /**
   * Send all notifications for a task (personal + channel if applicable)
   *
   * @param taskId Task ID
   * @param action Type of notification: 'created', 'assigned', 'reassigned', 'updated'
   * @param change Optional change description
   * @param createdByUsername Username of the user who created the task (for Slack display only)
   * @returns Object with success status and Slack thread_ts if posted to channel
   */
  async sendTaskNotifications(
    taskId: number,
    action: 'created' | 'assigned' | 'reassigned' | 'updated' = 'created',
    change?: string,
    createdByUsername?: string,
  ): Promise<{ success: boolean; thread_ts?: string }> {
    try {
      // Get task data
      const task = await this.getTaskById(taskId);
      console.log(task);
      if (!task) {
        this.logger.warn(`Task ${taskId} not found`);
        return { success: false };
      }

      let channelThreadTs: string | undefined;

      // 1. Send personal notifications if task is assigned
      if (task.assigned_user_id && task.assigned_user_id.trim() !== '') {
        await this.sendPersonalNotifications(task, action);
      }

      // 2. Check if task has guest-issue or guest-claim tags
      const tags = this.parseTags(task.tags);
      const hasGuestTags =
        tags.includes('guest-issue') ||
        tags.includes('guest-claim') ||
        tags.includes('cs-issue-tracking') ||
        tags.includes('cs issue tracking') ||
        tags.includes('issue-tracking');

      if (hasGuestTags && change !== 'update') {
        // Send to #issue-and-claims-tracking channel
        channelThreadTs = await this.sendChannelNotification(task, createdByUsername);
      }

      return { success: true, thread_ts: channelThreadTs };
    } catch (error) {
      this.logger.error(
        `Failed to send notifications for task ${taskId}:`,
        error.stack,
      );
      return { success: false };
    }
  }

  /**
   * Resend notifications manually (for "Resend Notification" button)
   *
   * @param taskId Task ID
   * @returns Success status
   */
  async resendTaskNotifications(
    taskId: number,
  ): Promise<{ success: boolean; thread_ts?: string }> {
    this.logger.log(`Manually resending notifications for task ${taskId}`);
    return await this.sendTaskNotifications(taskId, 'updated');
  }

  /**
   * Send personal notifications (Slack DM + Push) to assigned user
   */
  private async sendPersonalNotifications(
    task: TaskData,
    action: string,
  ): Promise<void> {
    try {
      // Get user info
      const user = await this.userModel
        .findOne({
          $or: [
            { email: task.assigned_user_id },
            { _id: task.assigned_user_id },
          ],
        })
        .exec();

      if (!user) {
        this.logger.warn(`User not found: ${task.assigned_user_id}`);
        return;
      }

      // Send Slack DM
      if (user.slack_profile_id) {
        await this.sendSlackDM(user, task, action);
      }

      // Send push notification
      try {
        await this.mobileNotificationsService.notifyTaskAssigned(
          task.assigned_user_id!,
          task.ID,
          task.name || task.description?.substring(0, 50) || 'Task',
        );
      } catch (error) {
        this.logger.error(`Failed to send push notification: ${error.message}`);
      }
    } catch (error) {
      this.logger.error('Failed to send personal notifications:', error.stack);
    }
  }

  /**
   * Send Slack DM to user
   */
  private async sendSlackDM(
    user: UserDocument,
    task: TaskData,
    action: string,
  ): Promise<void> {
    try {
      const taskUrl = `${keys.frontendUrl}/dashboard/tasks/${task.ID}`;

      const dueDate = task.due_date
        ? new Date(task.due_date).toLocaleDateString('en-US', {
            weekday: 'short',
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })
        : 'Not set';

      const actionText =
        action === 'assigned'
          ? 'assigned to you'
          : action === 'reassigned'
            ? 'reassigned to you'
            : 'updated';
      const emoji =
        action === 'assigned' ? '📋' : action === 'reassigned' ? '🔄' : '✏️';

      // Get enriched location context
      const locationContext = await this.getEnrichedLocationContext(
        task.task_parent,
        task.link_id,
      );

      const message = `${emoji} *Task ${actionText}*

*Name:* ${task.name || 'Untitled Task'}
*Description:* ${task.description || 'No description'}

${locationContext}

⏰ *Due:* ${dueDate}
🔥 *Priority:* ${task.priority}
📊 *Status:* ${task.status}

<${taskUrl}|View Task Details>`;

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

      this.logger.log(`Slack DM sent to ${user.email} for task ${task.ID}`);
    } catch (error) {
      this.logger.error('Failed to send Slack DM:', error.stack);
    }
  }

  /**
   * Send notification to #issue-and-claims-tracking channel
   * Returns thread_ts for future thread management
   */
  private async sendChannelNotification(
    task: TaskData,
    createdByUsername?: string,
  ): Promise<string | undefined> {
    try {
      //   const channelName = 'issue-and-claims-tracking';
      const channelName = 'issue-and-claims-tracking';

      // Construct and validate task URL
      const baseUrl = keys.gptGuestUrl;
      const taskUrl = `${baseUrl}/dashboard/tasks/${task.ID}`;

      // Log for debugging
      this.logger.debug(`Task URL: ${taskUrl}`);

      // Validate URL format
      if (!taskUrl.startsWith('http://') && !taskUrl.startsWith('https://')) {
        this.logger.error(`Invalid task URL format: ${taskUrl}`);
        return undefined;
      }

      const dueDate = task.due_date
        ? new Date(task.due_date).toLocaleDateString('en-US', {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })
        : 'Not set';

      const tags = this.parseTags(task.tags);
      const tagsText =
        tags.length > 0 ? tags.map((t) => `\`${t}\``).join(' ') : 'None';

      // Get enriched location context
      const locationContext = await this.getEnrichedLocationContext(
        task.task_parent,
        task.link_id,
      );

      // Add creator info if available
      const creatorInfo = createdByUsername ? `\n👨‍💼 *Created by:* ${createdByUsername}` : '';

      const message = `🚨 *New ${tags.includes('guest-claim') ? 'Guest Claim' : 'Guest Issue'}*

      

*Task #${task.ID}:* ${task.name || 'Untitled Task'}

*Summary:* ${task.description ? task.description.substring(0, 200) + (task.description.length > 200 ? '...' : '') : 'No description'}

${locationContext}${creatorInfo}

⏰ *Due:* ${dueDate}
🔥 *Priority:* ${task.priority}
📊 *Status:* ${task.status}
🏷️ *Tags:* ${tagsText}

<${taskUrl}|📋 View Full Task Details>`;

      const result = await this.slackClient.chat.postMessage({
        channel: channelName,
        text: `New ${tags.includes('guest-claim') ? 'Guest Claim' : 'Guest Issue'}: ${task.name || 'Untitled Task'}`,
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
                  text: '📋 View Task',
                },
                url: taskUrl,
                style: 'primary',
              },
            ],
          },
        ],
      });

      const threadTs = (result as any).ts;

      // Store thread_ts in database for future reference
      if (threadTs) {
        await this.dataSource.query(
          'UPDATE tasks SET slack_thread_ts = ? WHERE ID = ?',
          [threadTs, task.ID],
        );

        this.logger.log(
          `Channel notification sent to #${channelName} for task ${task.ID}, thread_ts: ${threadTs}`,
        );
      }

      return threadTs;
    } catch (error) {
      this.logger.error('Failed to send channel notification:', error.stack);
      return undefined;
    }
  }

  /**
   * Get task data from database
   */
  private async getTaskById(taskId: number): Promise<TaskData | null> {
    try {
      const query = `
        SELECT 
          ID,
          name,
          description,
          task_parent,
          link_id,
          assigned_user_id,
          priority,
          status,
          due_date,
          tags,
          slack_thread_ts
        FROM tasks
        WHERE ID = ?
        LIMIT 1
      `;

      const [rows] = await this.dataSource.query(query, [taskId]);
      if (rows) {
        return rows;
      }

      return null;
    } catch (error) {
      this.logger.error(`Failed to get task ${taskId}:`, error.stack);
      return null;
    }
  }

  /**
   * Parse tags JSON string to array
   */
  private parseTags(tagsJson?: string): string[] {
    if (!tagsJson) return [];
    try {
      const parsed = JSON.parse(tagsJson);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  /**
   * Get enriched location context based on task parent and link_id
   * Returns formatted string with relevant details
   */
  private async getEnrichedLocationContext(
    taskParent: string,
    linkId?: string,
  ): Promise<string> {
    if (!linkId) return 'N/A';

    try {
      switch (taskParent) {
        case 'reservation':
          return await this.getReservationContext(linkId);
        case 'building':
        case 'internal_name':
        case 'property':
        case 'unit':
          return await this.getBuildingContext(linkId);
        case 'multiunit':
          return await this.getMultiunitContext(linkId);
        case 'city':
          return await this.getCityContext(linkId);
        case 'company':
          return await this.getCompanyContext(linkId);
        default:
          return `📍 ${linkId}`;
      }
    } catch (error) {
      this.logger.error(
        `Failed to get enriched context for ${taskParent}/${linkId}:`,
        error.stack,
      );
      return `📍 ${linkId}`;
    }
  }

  /**
   * Get reservation details for notification context
   */
  private async getReservationContext(reservationId: string): Promise<string> {
    try {
      const query = `
        SELECT 
          r.reservation_id,
          r.channel_name,
          r.date_from,
          r.date_to,
          r.property_id,
          ma.city,
          aa.building,
          aa.multiunit_id,
          r.name,
          r.sur_name,
          r.reservation_status
        FROM reservations r
        LEFT JOIN apartment_attributes aa ON r.property_id = aa.internal_name
        LEFT JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
        WHERE reservation_id = ?
        LIMIT 1
      `;

      const [reservation] = await this.dataSource.query(query, [reservationId]);

      if (!reservation) {
        return `Reservation: ${reservationId}`;
      }

      const dateFrom = new Date(reservation.date_from).toLocaleDateString(
        'en-US',
        {
          month: 'short',
          day: 'numeric',
        },
      );
      const dateTo = new Date(reservation.date_to).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
      });

      const guestName =
        [reservation.name, reservation.sur_name].filter(Boolean).join(' ') ||
        'Unknown Guest';

      // Build location hierarchy with proper formatting
      const building = reservation.building || 'Unknown Building';
      const multiunit = reservation.multiunit_id || 'N/A';
      const unitNumber = reservation.property_id || 'N/A';
      const city = reservation.city || 'Unknown City';

      return `🏨 *Reservation <${keys.gptGuestUrl}/dashboard/reservations/${reservationId}|${reservationId}>*
📅 ${dateFrom} - ${dateTo}
👤 Guest: ${guestName}
🏙️ City: ${city}
🏢 Building: ${building}
🏘️ Multiunit: ${multiunit}
🚪 Unit: ${unitNumber}
📺 Channel: ${reservation.channel_name || 'Direct'}
📊 Status: ${reservation.reservation_status || 'Unknown'}`;
    } catch (error) {
      this.logger.error(
        `Failed to get reservation context for ${reservationId}:`,
        error.message,
      );
      return `Reservation: ${reservationId}`;
    }
  }

  /**
   * Get building details for notification context
   */
  private async getBuildingContext(buildingId: string): Promise<string> {
    try {
      const query = `
        SELECT 
          aa.internal_name,
          aa.multiunit_id,
          ma.city
        FROM apartment_attributes aa
        LEFT JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
        WHERE aa.internal_name = ?
        LIMIT 1
      `;

      const [building] = await this.dataSource.query(query, [buildingId]);

      if (!building) {
        return `🏢 Building: ${buildingId}`;
      }

      const city = building.city || 'Unknown City';
      const multiunit = building.multiunit_id || 'N/A';
      const unit = building.internal_name || buildingId;

      return `🏙️ City: ${city}
🏢 Building: ${building.internal_name}
🏘️ Multiunit: ${multiunit}
🚪 Unit: ${unit}`;
    } catch (error) {
      this.logger.error(
        `Failed to get building context for ${buildingId}:`,
        error.message,
      );
      return `🏢 Building: ${buildingId}`;
    }
  }

  /**
   * Get multiunit details for notification context
   */
  private async getMultiunitContext(multiunitId: string): Promise<string> {
    try {
      const query = `
        SELECT 
          ma.multiunit_id,
          ma.city,
          aa.building
        FROM multiunit_attributes ma
        LEFT JOIN apartment_attributes aa ON ma.multiunit_id = aa.multiunit_id
        WHERE ma.multiunit_id = ?
        LIMIT 1
      `;

      const [multiunit] = await this.dataSource.query(query, [multiunitId]);

      if (!multiunit) {
        return `🏘️ Multiunit: ${multiunitId}`;
      }

      const city = multiunit.city || 'Unknown City';
      const building = multiunit.building || 'N/A';

      return `🏙️ City: ${city}
🏢 Building: ${building}
🏘️ Multiunit: ${multiunitId}`;
    } catch (error) {
      this.logger.error(
        `Failed to get multiunit context for ${multiunitId}:`,
        error.message,
      );
      return `🏘️ Multiunit: ${multiunitId}`;
    }
  }

  /**
   * Get city details for notification context
   */
  private async getCityContext(cityName: string): Promise<string> {
    return `🏙️ *${cityName}*`;
  }

  /**
   * Get company details for notification context
   */
  private async getCompanyContext(companyName: string): Promise<string> {
    return `🏢 *Company:* ${companyName}`;
  }

  /**
   * Get Slack thread URL for a task
   * Returns null if no thread_ts exists
   */
  async getSlackThreadUrl(taskId: number): Promise<string | null> {
    try {
      const task = await this.getTaskById(taskId);
      if (!task || !task.slack_thread_ts) {
        return null;
      }

      // Slack thread URL format: https://workspace.slack.com/archives/CHANNEL_ID/pTHREAD_TS
      const channelId = 'C08T7LJM4QK'; // TODO: Store channel ID or look it up
      const threadTs = task.slack_thread_ts.replace('.', '');

      return `slack://channel?team=T02SXS3SHC1&id=${channelId}&message=${threadTs}`;
    } catch (error) {
      this.logger.error(`Failed to get Slack thread URL: ${error.message}`);
      return null;
    }
  }
}
