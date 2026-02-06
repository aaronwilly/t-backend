import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { keys } from 'src/configs/keys';
import { WebClient } from '@slack/web-api';

/**
 * Service responsible for handling workflows when checkout cleaning tasks are completed.
 *
 * When a task with tag 'checkout-cleaning' is marked as 'done'/'completed', this service:
 * 1. Updates apartment_attributes_apt_ready to 'cleaned' or 'ready'
 * 2. Creates a Zendesk ticket summarizing comments and requirements for staff review
 * 3. Sends template message to upcoming checkin guest if conditions are met
 */
@Injectable()
export class CheckoutCleaningCompletionService {
  private readonly logger = new Logger(CheckoutCleaningCompletionService.name);
  private slackClient: WebClient;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly httpService: HttpService,
  ) {
    this.slackClient = new WebClient(keys.slackBotToken);
  }

  /**
   * Main handler for checkout cleaning task completion
   * @param taskId - The task ID that was completed
   */
  async handleCheckoutCleaningCompletion(taskId: number): Promise<void> {
    try {
      this.logger.log(
        `🧹 Processing checkout cleaning completion for task ${taskId}`,
      );

      // Get task details with comments
      const taskDetails = await this.getTaskDetails(taskId);
      if (!taskDetails) {
        this.logger.warn(`Task ${taskId} not found`);
        return;
      }

      // Get property/apartment details
      const propertyId = taskDetails.link_id;
      if (!propertyId || taskDetails.task_parent !== 'internal_name') {
        this.logger.warn(
          `Task ${taskId} is not linked to an internal_name property`,
        );
        return;
      }

      // 1. Update apartment_attributes_apt_ready status
      // await this.updateApartmentCleaningStatus(propertyId, 'cleaned');

      // 2. Create Zendesk ticket for staff review
      await this.createZendeskProcessingTicket(taskDetails);

      // 3. Check and send early checkin message if applicable
      // await this.sendEarlyCheckinMessageIfApplicable(propertyId, taskId);

      this.logger.log(
        `✅ Completed checkout cleaning workflow for task ${taskId}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to process checkout cleaning completion for task ${taskId}:`,
        error.stack,
      );
      // Don't throw - we don't want to fail the task update if workflow fails
    }
  }

  /**
   * Get task details including comments and requirements
   */
  private async getTaskDetails(taskId: number): Promise<any> {
    const query = `
      SELECT 
        t.ID as id,
        t.name,
        t.description,
        t.link_id,
        t.task_parent,
        t.external_id,
        t.category,
        t.subcategory,
        t.tags,
        t.created_at,
        t.updated_at,
        GROUP_CONCAT(
          DISTINCT CONCAT(tc.user_email, ': ', tc.content) 
          SEPARATOR '; '
        ) as comments
      FROM tasks t
      LEFT JOIN task_comments tc ON t.id = tc.task_id AND tc.deleted_at IS NULL
      WHERE t.id = ?
      GROUP BY t.id
    `;

    const result = await this.dataSource.query(query, [taskId]);
    if (!result || result.length === 0) return null;

    const taskData = result[0];

    // Fetch requirements if they exist
    const requirementsQuery = `
      SELECT 
        tr.id,
        tr.requirements_template_id,
        tr.all_completed,
        tr.completion_percentage,
        rt.name as template_name,
        rt.description as template_description,
        GROUP_CONCAT(
          CONCAT(
            ri.label, ' (', 
            CASE WHEN rf.completed = 1 THEN '✓' ELSE '✗' END,
            CASE WHEN ri.required = 1 THEN ' - Required' ELSE '' END,
            ')'
          )
          SEPARATOR '\n          '
        ) as requirements_list
      FROM task_requirements tr
      LEFT JOIN requirements_templates rt ON tr.requirements_template_id = rt.id
      LEFT JOIN requirement_fulfillments rf ON tr.id = rf.task_requirements_id
      LEFT JOIN requirement_items ri ON rf.requirement_item_id = ri.id
      WHERE tr.task_id = ?
      GROUP BY tr.id
    `;

    const requirementsResult = await this.dataSource.query(requirementsQuery, [
      taskId,
    ]);
    taskData.requirements =
      requirementsResult && requirementsResult.length > 0
        ? requirementsResult[0]
        : null;

    return taskData;
  }

  /**
   * Update apartment_attributes_apt_ready status
   */
  private async updateApartmentCleaningStatus(
    internalName: string,
    status: 'cleaned' | 'ready',
  ): Promise<void> {
    try {
      const query = `
        UPDATE apartment_attributes 
        SET apartment_attributes_apt_ready = ? 
        WHERE internal_name = ?
      `;

      await this.dataSource.query(query, [status, internalName]);
      this.logger.log(`Updated ${internalName} cleaning status to: ${status}`);
    } catch (error) {
      this.logger.error(
        `Failed to update apartment cleaning status for ${internalName}:`,
        error.message,
      );
      throw error;
    }
  }

  /**
   * Create Zendesk ticket for cleaning processing/review
   * Uses the same approach as zendesk-reservation service
   */
  private async createZendeskProcessingTicket(taskDetails: any): Promise<void> {
    try {
      const ticketSubject = `Cleaning Submitted: ${taskDetails.link_id}`;

      // Build requirements section if exists
      let requirementsSection = '';
      if (taskDetails.requirements) {
        requirementsSection = `

📋 REQUIREMENTS (${taskDetails.requirements.completion_percentage}% Complete):
Template: ${taskDetails.requirements.template_name}
${taskDetails.requirements.template_description || ''}

Checklist:
          ${taskDetails.requirements.requirements_list || 'No items'}
        `.trim();
      }

      const ticketBody = `
A new cleaning task has been completed:
- Task ID: ${taskDetails.id}
- Property: ${taskDetails.link_id}
- Task Name: ${taskDetails.name}
- Category: ${taskDetails.category}
- Subcategory: ${taskDetails.subcategory}
- Tags: ${taskDetails.tags || 'None'}

💬 COMMENTS:
${taskDetails.comments || 'No comments'}
${requirementsSection}

🔗 Links:
${taskDetails.id ? `- Task Details: ${keys.gptGuestUrl}/dashboard/tasks/${taskDetails.id}` : ''}

Please review the task submission.
      `.trim();

      // Use direct API endpoint with x-api-key authentication (same as zendesk-reservation service)
      const payload = {
        comment: ticketBody,
        ticket_subject: ticketSubject,
        publicity: false,
        reservation: {},
        email_override: false,
        ticket_status: 'open',
        tags: ['cleaning', 'processing'],
      };

      const apiUrl =
        'https://fqpf4b97ni.execute-api.us-east-1.amazonaws.com/dev/zendesk/create-zendesk-ticket-on-behalf';
      const headers = {
        'x-api-key': process.env.AWS_ZENDESK_TICKET_CREATE_TOKEN,
        'Content-Type': 'application/json',
      };

      const response = await firstValueFrom(
        this.httpService.post(apiUrl, payload, { headers, timeout: 10000 }),
      );

      this.logger.log(
        `✅ Created Zendesk ticket for task ${taskDetails.id}:`,
        response.data,
      );
      this.logger.log(`payload: ${JSON.stringify(payload, null, 2)}`);
    } catch (error) {
      this.logger.error(
        `Failed to create Zendesk ticket for task ${taskDetails.id}:`,
        error.message,
      );
      // Don't throw - creating ticket is not critical
    }
  }

  /**
   * Check if there's a same-day checkin and send early checkin message if conditions are met
   */
  private async sendEarlyCheckinMessageIfApplicable(
    internalName: string,
    taskId: number,
  ): Promise<void> {
    try {
      // Check if there's a reservation checking in today
      const checkinQuery = `
        SELECT 
          r.reservation_id,
          r.date_from,
          r.user_id,
          aa.apartment_attributes_apt_ready as old_status,
          pr.apt_codes,
          ma.checkin_time,
          ma.timezone,
          ma.city
        FROM reservations r
        LEFT JOIN apartment_attributes aa ON r.property_id = aa.internal_name
        LEFT JOIN multiunit_attributes ma ON r.multiunit_id = ma.multiunit_id
        LEFT JOIN perm_res pr ON r.reservation_id = pr.reservation_id
        WHERE aa.internal_name = ?
          AND DATE(r.date_from) = CURDATE()
          AND r.reservation_status = 'active'
        LIMIT 1
      `;

      const checkinResult = await this.dataSource.query(checkinQuery, [
        internalName,
      ]);

      if (!checkinResult || checkinResult.length === 0) {
        this.logger.debug(`No same-day checkin found for ${internalName}`);
        return;
      }

      const checkin = checkinResult[0];

      // Check if apartment codes are blocked - if so, don't send message to guest
      if (checkin && checkin.apt_codes === 'blocked') {
        this.logger.warn(
          `🚫 Cleaning completed but apartment ${internalName} has blocked apt_codes - not sending guest message`,
        );

        // Send Slack notification to city operations team about blocked apartment
        await this.sendSlackNotificationForBlockedApartment(
          internalName,
          checkin.reservation_id,
          checkin.city,
          taskId,
        );
        return;
      }

      // Check if apartment was previously dirty/cleaning/blocked/in_progress
      if (checkin) {
        const wasNotReady = [
          'dirty',
          'cleaning',
          'blocked',
          'in_progress',
        ].includes(checkin.old_status);

        if (!wasNotReady) {
          this.logger.debug(
            `Apartment ${internalName} was already ready, skipping message`,
          );
          return;
        }
      }

      // Check if early checkin message was already sent
      const messageCheckQuery = `
        SELECT 1 FROM logs
        WHERE key_type = 'reservation'
          AND \`key\` = ?
          AND log_type = 'message'
          AND JSON_CONTAINS(data, '{"template_name": "Apartment Ready Early"}')
        LIMIT 1
      `;

      if (checkin) {
        const messageCheck = await this.dataSource.query(messageCheckQuery, [
          checkin.reservation_id,
        ]);

        if (messageCheck && messageCheck.length > 0) {
          this.logger.debug(
            `Early checkin message already sent for reservation ${checkin.reservation_id}`,
          );
          return;
        }
      }
      if (checkin) {
        // Check if current time is before checkin time
        const now = new Date();
        const [hours, minutes] = (checkin.checkin_time || '15:00:00').split(
          ':',
        );
        const checkinTime = new Date();
        checkinTime.setHours(parseInt(hours), parseInt(minutes), 0);

        const hoursDiff =
          (checkinTime.getTime() - now.getTime()) / (1000 * 60 * 60);

        // Only send if we're more than 0.3 hours (18 minutes) before checkin
        if (hoursDiff > 0.3) {
          await this.sendApartmentReadyMessage(checkin.reservation_id);
          this.logger.log(
            `✉️ Sent early checkin message for reservation ${checkin.reservation_id}`,
          );
        } else {
          this.logger.debug(
            `Too close to checkin time (${hoursDiff.toFixed(2)} hours), skipping message`,
          );
        }
      }
    } catch (error) {
      this.logger.error(
        `Failed to send early checkin message for ${internalName}:`,
        error.message,
      );
      // Don't throw - message sending is not critical
    }
  }

  /**
   * Send "Apartment Ready Early" template message
   * Uses same endpoint as Zendesk ticket creation with different payload
   * Python equivalent: client.invoke(FunctionName="auto-messages-dev-send_message")
   */
  private async sendApartmentReadyMessage(
    reservationId: string,
  ): Promise<void> {
    try {
      // Get reservation details for template message
      const resQuery = `
        SELECT r.*, pr.*, aa.*, ma.*, c.*
        FROM reservations r
        LEFT JOIN perm_res pr ON r.reservation_id = pr.reservation_id
        INNER JOIN apartment_attributes aa ON r.property_id = aa.internal_name
        INNER JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
        LEFT JOIN cities c ON ma.city = c.city
        WHERE r.reservation_id = ?
      `;

      const resResult = await this.dataSource.query(resQuery, [reservationId]);
      if (!resResult || resResult.length === 0) {
        throw new Error(`Reservation ${reservationId} not found`);
      }

      const guestInfo = resResult[0];

      // Get template message (Template ID 7 = "Apartment Ready Early")
      const templateQuery = `
        SELECT message, subject FROM message_template 
        WHERE id = ?
      `;
      const templateResult = await this.dataSource.query(templateQuery, [7]);

      if (!templateResult || templateResult.length === 0) {
        throw new Error('Template ID 7 not found');
      }

      const template = templateResult[0];

      // Filter out datetime objects from guest_info
      const filteredGuestInfo = Object.fromEntries(
        Object.entries(guestInfo).filter(
          ([_key, value]) => !(value instanceof Date),
        ),
      );

      // Use SAME endpoint as Zendesk ticket creation
      const payload = {
        comment: template.message,
        ticket_subject: template.subject,
        publicity: false,
        reservation: filteredGuestInfo,
        email_override: false,
        ticket_status: 'solved',
      };

      const apiUrl =
        'https://fqpf4b97ni.execute-api.us-east-1.amazonaws.com/dev/zendesk/create-zendesk-ticket-on-behalf';
      const headers = {
        'x-api-key': process.env.AWS_ZENDESK_TICKET_CREATE_TOKEN,
        'Content-Type': 'application/json',
      };

      const response = await firstValueFrom(
        this.httpService.post(apiUrl, payload, { headers, timeout: 10000 }),
      );
      this.logger.log(
        `✉️ Sent early checkin template message for reservation ${reservationId}:`,
        response.data,
      );
    } catch (error) {
      this.logger.error(
        `Failed to send apartment ready message for reservation ${reservationId}:`,
        error.message,
      );
      throw error;
    }
  }

  /**
   * Send Slack notification to city operations team about blocked apartment
   */
  private async sendSlackNotificationForBlockedApartment(
    internalName: string,
    reservationId: string,
    city: string,
    taskId: number,
  ): Promise<void> {
    try {
      const channelName = this.convertCityToChannelName(city);
      
      // Get enriched property details with building and multiunit
      let locationDetails = `• *Unit:* ${internalName}\n• *City:* ${city}`;
      try {
        const [propertyDetails] = await this.dataSource.query(
          `SELECT aa.building, aa.multiunit_id 
           FROM apartment_attributes aa 
           WHERE aa.internal_name = ? 
           LIMIT 1`,
          [internalName]
        );
        
        if (propertyDetails) {
          locationDetails = 
            `• *City:* ${city}\n` +
            `• *Building:* ${propertyDetails.building || 'N/A'}\n` +
            `• *Multiunit:* ${propertyDetails.multiunit_id || 'N/A'}\n` +
            `• *Unit:* ${internalName}`;
        }
      } catch (err) {
        this.logger.warn(`Could not fetch property details for ${internalName}`);
      }
      
      const message =
        `🚨 *Cleaning Completed but Apartment is Blocked*\n\n` +
        `• *Reservation:* ${reservationId}\n` +
        `${locationDetails}\n` +
        `• *Status:* Cleaning completed but apartment codes are BLOCKED\n` +
        `• *Action:* Guest was NOT notified about early checkin\n\n` +
        `Please review apartment status and update codes if needed.\n` +
        `${keys.gptGuestUrl}/dashboard/tasks/${taskId}`;

      // Get channel ID
      const channelsResponse = await this.slackClient.conversations.list({
        types: 'public_channel,private_channel',
        limit: 1000,
      });

      const channel = (channelsResponse.channels || []).find(
        (c: any) => c.name === channelName,
      );

      if (!channel) {
        this.logger.warn(
          `Slack channel '${channelName}' not found, falling back to critical-errors`,
        );
        // Fallback to critical-errors channel
        const fallbackChannel = (channelsResponse.channels || []).find(
          (c: any) => c.name === 'critical-errors',
        );
        if (fallbackChannel) {
          await this.slackClient.chat.postMessage({
            channel: fallbackChannel.id,
            text: message,
          });
        }
        return;
      }

      // Send message
      await this.slackClient.chat.postMessage({
        channel: channel.id,
        text: message,
      });

      this.logger.log(
        `📢 Sent Slack notification to ${channelName} for blocked apartment ${internalName}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to send Slack notification for blocked apartment ${internalName}:`,
        error.message,
      );
      // Don't throw - Slack notification failure should not stop the workflow
    }
  }

  /**
   * Convert city name to Slack channel name
   * Examples: "nashville" -> "na-ground-operations", "san-diego" -> "sd-ground-operations"
   */
  private convertCityToChannelName(city: string): string {
    if (!city) return 'critical-errors';
    if (city.includes('-')) {
      const parts = city.split('-');
      return `${parts[0][0]}${parts[1][0]}-ground-operations`;
    }
    return `${city.slice(0, 2)}-ground-operations`;
  }
}
