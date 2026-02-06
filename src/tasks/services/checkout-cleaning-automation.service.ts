import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { HttpService } from '@nestjs/axios';
import { TaskNotificationService } from './task-notification.service';
import { firstValueFrom } from 'rxjs';

interface ReservationData {
  reservation_id: string;
  property_id: string;
  date_from: string;
  date_to: string;
  is_archived: string;
  reservation_status: string;
  name: string;
  sur_name: string;
  email: string;
  phone: string;
  number_of_guests: string;
  cancel_type_id: string | null;
}

/**
 * Service responsible for automated creation and management of checkout cleaning tasks
 * linked to reservations.
 *
 * Queries reservations directly from MySQL reservation_history database
 */
@Injectable()
export class CheckoutCleaningAutomationService {
  private readonly logger = new Logger(CheckoutCleaningAutomationService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly httpService: HttpService,
    private readonly taskNotificationService: TaskNotificationService,
  ) {}

  /**
   * Main webhook processor - queries reservation and handles logic
   *
   * @param reservationId The reservation ID from webhook
   * @param action The action: 'created' | 'updated' | 'cancelled'
   * @returns The task ID if created/updated, null otherwise
   */
  async processReservationWebhook(
    reservationId: string,
    action: 'created' | 'updated' | 'cancelled',
  ): Promise<number | null> {
    try {
      // 1. Query the reservation from MySQL
      const reservation = await this.getReservationById(reservationId);

      if (!reservation) {
        this.logger.warn(`Reservation ${reservationId} not found in database`);
        return null;
      }

      // 2. Check if cleaning task already exists
      const existingTask =
        await this.findCleaningTaskForReservation(reservationId);

      // 3. Determine reservation status
      const isCancelled =
        reservation.reservation_status.toLowerCase() === 'cancelled';

      const isActive = reservation.reservation_status === 'active';

      // Debug logging
      this.logger.debug(
        `Reservation ${reservationId} status check: ` +
          `status="${reservation.reservation_status}", ` +
          `is_archived="${reservation.is_archived}", ` +
          `isCancelled=${isCancelled}, isActive=${isActive}`,
      );

      // 4. Handle based on action and state
      if (
        action === 'created' ||
        (action === 'updated' && !existingTask && isActive)
      ) {
        // Create new task if it doesn't exist and reservation is active
        if (!existingTask && isActive && reservation.date_to) {
          return await this.createCleaningTaskForReservation(reservation);
        }
        return existingTask?.id || null;
      }

      if (action === 'cancelled' || (action === 'updated' && isCancelled)) {
        // Handle cancellation
        if (existingTask) {
          await this.handleReservationCancellation(reservation, existingTask);
        }
        return existingTask?.id || null;
      }

      if (action === 'updated' && existingTask && isActive) {
        // Check if checkout date changed
        const taskDueDate = new Date(existingTask.due_date);
        const checkoutDate = new Date(reservation.date_to);

        const taskDueDateStr = taskDueDate.toISOString().slice(0, 10);
        const checkoutDateStr = checkoutDate.toISOString().slice(0, 10);

        if (taskDueDateStr !== checkoutDateStr) {
          this.logger.log(
            `Checkout date changed for reservation ${reservationId}: ${taskDueDateStr} → ${checkoutDateStr}`,
          );
          await this.updateCleaningTaskDueDate(reservationId, checkoutDate);
        }
        return existingTask.id;
      }

      return existingTask?.id || null;
    } catch (error) {
      this.logger.error(
        `Failed to process webhook for reservation ${reservationId}:`,
        error.stack,
      );
      throw error;
    }
  }

  /**
   * Queries reservation from MySQL reservation_history database
   */
  private async getReservationById(
    reservationId: string,
  ): Promise<ReservationData | null> {
    try {
      const query = `
        SELECT 
          reservation_id,
          property_id,
          date_from,
          date_to,
          reservation_status,
          is_archived,
          name,
          sur_name,
          email,
          phone,
          number_of_guests,
          cancel_type_id
        FROM reservations
        WHERE reservation_id = ?
        LIMIT 1
      `;

      const rows = await this.dataSource.query(query, [reservationId]);
      if (rows && rows.length > 0) {
        return rows[0];
      }

      return null;
    } catch (error) {
      this.logger.error(
        `Failed to query reservation ${reservationId}:`,
        error.stack,
      );
      return null;
    }
  }

  /**
   * Creates a checkout cleaning task for a given reservation
   */
  private async createCleaningTaskForReservation(
    reservation: ReservationData,
  ): Promise<number | null> {
    try {
      // Skip if reservation doesn't have required data
      if (!reservation.date_to) {
        this.logger.warn(
          `Skipping cleaning task creation for reservation ${reservation.reservation_id}: missing date_to`,
        );
        return null;
      }

      // Generate task details
      const name = this.generateTaskName(reservation);
      const description = this.generateTaskDescription(reservation);
      const dueDate = this.formatDateTimeForMySQL(
        new Date(reservation.date_to),
      );
      const startDate = this.calculateStartDate(new Date(reservation.date_to));
      const tags = JSON.stringify(['checkout-cleaning', 'automated']);

      // Insert task into MySQL
      const insertSql = `
        INSERT INTO tasks (
          link_id,
          task_parent,
          assigned_user_id,
          priority,
          description,
          status,
          engagement_status,
          due_date,
          start_date,
          category,
          name,
          tags,
          auto_generated,
          hide_if_not_active
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;

      const values = [
        reservation.reservation_id, // link_id
        'reservation', // task_parent
        '', // assigned_user_id (empty for AI assignment)
        'medium', // priority
        description,
        'pending', // status
        'confirmed', // engagement_status
        dueDate,
        startDate,
        'housekeeping', // category
        name,
        tags,
        1, // auto_generated = true
        0, // hide_if_not_active = false
      ];

      const result = await this.dataSource.query(insertSql, values);
      const taskId = (result as any)?.insertId;

      this.logger.log(
        `✅ Created checkout cleaning task ${taskId} for reservation ${reservation.reservation_id}`,
      );

      // Send notifications (Slack + push + channel if guest tags)
      await this.sendTaskNotifications(taskId, 'created');

      // Update task embeddings via FastAPI
      await this.updateTaskEmbeddings(taskId);

      return taskId;
    } catch (error) {
      this.logger.error(
        `Failed to create cleaning task for reservation ${reservation.reservation_id}:`,
        error.stack,
      );
      return null;
    }
  }

  /**
   * Finds an existing checkout cleaning task for a reservation
   */
  async findCleaningTaskForReservation(
    reservationId: string,
  ): Promise<{ id: number; due_date: Date; status: string } | null> {
    try {
      const query = `
        SELECT ID as id, due_date, status
        FROM tasks
        WHERE link_id = ?
          AND task_parent = 'reservation'
          AND (subcategory = 'checkout_cleaning' OR JSON_CONTAINS(tags, '"checkout-cleaning"'))
          AND status NOT IN ('voided', 'completed', 'done')
        ORDER BY created_at DESC
        LIMIT 1
      `;

      const rows = await this.dataSource.query(query, [reservationId]);
      if (rows && rows.length > 0) {
        return rows[0];
      }

      return null;
    } catch (error) {
      this.logger.error(
        `Failed to find cleaning task for reservation ${reservationId}:`,
        error.stack,
      );
      return null;
    }
  }

  /**
   * Updates the due date of a cleaning task when reservation checkout date changes
   */
  private async updateCleaningTaskDueDate(
    reservationId: string,
    newCheckoutDate: Date,
  ): Promise<void> {
    try {
      const task = await this.findCleaningTaskForReservation(reservationId);

      if (!task) {
        this.logger.warn(
          `No cleaning task found to update for reservation ${reservationId}`,
        );
        return;
      }

      const newDueDate = this.formatDateTimeForMySQL(newCheckoutDate);
      const newStartDate = this.calculateStartDate(newCheckoutDate);

      const updateSql = `
        UPDATE tasks
        SET due_date = ?,
            start_date = ?,
            updated_at = CURRENT_TIMESTAMP
        WHERE ID = ?
      `;

      await this.dataSource.query(updateSql, [
        newDueDate,
        newStartDate,
        task.id,
      ]);

      this.logger.log(
        `🔄 Updated cleaning task ${task.id} due date to ${newDueDate} for reservation ${reservationId}`,
      );

      // Send notifications for update
      await this.sendTaskNotifications(task.id, 'updated');

      // Update task embeddings via FastAPI
      await this.updateTaskEmbeddings(task.id);
    } catch (error) {
      this.logger.error(
        `Failed to update cleaning task for reservation ${reservationId}:`,
        error.stack,
      );
    }
  }

  /**
   * Handles reservation cancellation logic:
   * - Before check-in: Delete/void the cleaning task
   * - After check-in: Update due date to cancellation date (same-day cleaning)
   */
  private async handleReservationCancellation(
    reservation: ReservationData,
    task: { id: number; due_date: Date; status: string },
  ): Promise<void> {
    try {
      const now = new Date();
      const checkInDate = reservation.date_from
        ? new Date(reservation.date_from)
        : null;

      // Determine if cancellation is before or after check-in
      const isCancelledBeforeCheckIn = !checkInDate || now < checkInDate;

      if (isCancelledBeforeCheckIn) {
        // Cancelled before check-in: Void the task
        const voidSql = `
          UPDATE tasks
          SET status = 'voided',
              updated_at = CURRENT_TIMESTAMP
          WHERE ID = ?
        `;

        await this.dataSource.query(voidSql, [task.id]);

        this.logger.log(
          `❌ Voided cleaning task ${task.id} for reservation ${reservation.reservation_id} (cancelled before check-in)`,
        );

        // Send notifications for cancellation
        await this.sendTaskNotifications(task.id, 'updated');

        // Update embeddings
        await this.updateTaskEmbeddings(task.id);
      } else {
        // Cancelled after check-in: Update due date to today (same-day cleaning)
        const dueDateStr = this.formatDateTimeForMySQL(now);

        const updateSql = `
          UPDATE tasks
          SET due_date = ?,
              updated_at = CURRENT_TIMESTAMP
          WHERE ID = ?
        `;

        await this.dataSource.query(updateSql, [dueDateStr, task.id]);

        this.logger.log(
          `⚡ Updated cleaning task ${task.id} to same-day cleaning (${dueDateStr}) for reservation ${reservation.reservation_id} (cancelled after check-in)`,
        );

        // Send notifications for update
        await this.sendTaskNotifications(task.id, 'updated');

        // Update embeddings
        await this.updateTaskEmbeddings(task.id);
      }
    } catch (error) {
      this.logger.error(
        `Failed to handle cancellation for reservation ${reservation.reservation_id}:`,
        error.stack,
      );
    }
  }

  /**
   * Generates a task name from reservation data
   */
  private generateTaskName(reservation: ReservationData): string {
    const property = reservation.property_id || 'Unknown Property';
    const guestName =
      reservation.name && reservation.sur_name
        ? `${reservation.name} ${reservation.sur_name}`
        : reservation.name || 'Guest';

    return `Checkout Cleaning - ${property} (${guestName})`;
  }

  /**
   * Generates a task description with reservation details
   */
  private generateTaskDescription(reservation: ReservationData): string {
    const lines = [
      'Automated checkout cleaning task',
      '',
      `Reservation ID: ${reservation.reservation_id}`,
      `Property: ${reservation.property_id || 'N/A'}`,
      `Guest: ${reservation.name || ''} ${reservation.sur_name || ''}`.trim() ||
        'N/A',
      `Check-in: ${this.formatDate(reservation.date_from)}`,
      `Check-out: ${this.formatDate(reservation.date_to)}`,
      `Guests: ${reservation.number_of_guests || 'N/A'}`,
      '',
      'Please complete checkout cleaning before the checkout time.',
    ];

    return lines.join('\n');
  }

  /**
   * Calculates start date (2 hours before checkout)
   */
  private calculateStartDate(checkOutDate: Date): string {
    const startDate = new Date(checkOutDate);
    startDate.setHours(startDate.getHours() - 2);
    return this.formatDateTimeForMySQL(startDate);
  }

  /**
   * Formats a Date object for MySQL DATETIME (YYYY-MM-DD HH:MM:SS)
   */
  private formatDateTimeForMySQL(date: Date): string {
    return date.toISOString().slice(0, 19).replace('T', ' ');
  }

  /**
   * Formats a Date for display (YYYY-MM-DD)
   */
  private formatDate(date: string | Date | null | undefined): string {
    if (!date) return 'N/A';
    return new Date(date).toISOString().slice(0, 10);
  }

  /**
   * Send task notifications via TaskNotificationService
   * Sends personal Slack DM + push + channel notifications
   */
  private async sendTaskNotifications(
    taskId: number,
    action: 'created' | 'updated',
  ): Promise<void> {
    try {
      await this.taskNotificationService.sendTaskNotifications(taskId, action);
      this.logger.log(`📢 Notifications sent for task ${taskId}`);
    } catch (error) {
      this.logger.error(
        `Failed to send notifications for task ${taskId}:`,
        error.message,
      );
      // Don't throw - notifications should not block task operations
    }
  }

  /**
   * Update task embeddings by calling FastAPI endpoint
   * Calls https://fast.gptpricing.com/tasks/create-task-embeddings
   */
  private async updateTaskEmbeddings(taskId: number): Promise<void> {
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
            timeout: 60000, // 60 second timeout
          },
        ),
      );

      // Update the embeddings_updated_at timestamp
      await this.dataSource.query(
        'UPDATE tasks SET embeddings_updated_at = NOW() WHERE ID = ?',
        [taskId],
      );

      this.logger.log(`🔄 Updated embeddings for task ${taskId}`);
    } catch (error) {
      this.logger.error(
        `Failed to update embeddings for task ${taskId}:`,
        error.message,
      );
      // Don't throw - embeddings should not block task operations
    }
  }
}
