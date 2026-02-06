import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CheckoutCleaningAutomationService } from 'src/tasks/services/checkout-cleaning-automation.service';

interface ReservationRow {
  reservation_id: string;
  property_id: string;
  date_from: string;
  date_to: string;
  reservation_status: string;
  is_archived: string;
}

/**
 * Cron service that periodically checks all active reservations
 * and ensures they have linked checkout cleaning tasks
 *
 * Runs every 6 hours to catch any missed webhooks or manual reservations
 * Queries MySQL reservation_history database directly
 */
@Injectable()
export class CleaningTaskCheckerService {
  private readonly logger = new Logger(CleaningTaskCheckerService.name);
  private isRunning = false;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly cleaningAutomationService: CheckoutCleaningAutomationService,
  ) {}

  /**
   * Runs every 6 hours (00:00, 06:00, 12:00, 18:00)
   * Checks all active reservations and creates missing cleaning tasks
   */
  @Cron('0 */6 * * *', {
    name: 'cleaning-task-checker',
    timeZone: 'America/New_York',
  })
  async checkAndCreateMissingCleaningTasks() {
    if (this.isRunning) {
      this.logger.warn('Cleaning task checker is already running, skipping...');
      return;
    }

    this.isRunning = true;
    const startTime = Date.now();

    this.logger.log('🧹 Starting cleaning task checker cron...');

    try {
      // Query all active reservations from MySQL
      const activeReservations = await this.getActiveReservations();

      // Query recently cancelled reservations
      const cancelledReservations =
        await this.getRecentlyCancelledReservations();

      this.logger.log(
        `Found ${activeReservations.length} active and ${cancelledReservations.length} cancelled reservations to check`,
      );

      let tasksCreated = 0;
      let tasksUpdated = 0;
      let tasksVoided = 0;
      let errors = 0;

      // Process active reservations
      for (const reservation of activeReservations) {
        try {
          const existingTask =
            await this.cleaningAutomationService.findCleaningTaskForReservation(
              reservation.reservation_id,
            );

          if (!existingTask) {
            // Task missing - trigger webhook processor
            const taskId =
              await this.cleaningAutomationService.processReservationWebhook(
                reservation.reservation_id,
                'created',
              );

            if (taskId) {
              tasksCreated++;
              this.logger.log(
                `✅ Created missing cleaning task ${taskId} for reservation ${reservation.reservation_id}`,
              );
            }
          } else {
            // Task exists - verify due date matches checkout date
            const taskDueDate = new Date(existingTask.due_date);
            const checkoutDate = new Date(reservation.date_to);

            // Compare dates (ignore time for now)
            const taskDueDateStr = taskDueDate.toISOString().slice(0, 10);
            const checkoutDateStr = checkoutDate.toISOString().slice(0, 10);

            if (taskDueDateStr !== checkoutDateStr) {
              // Due date mismatch - trigger update
              await this.cleaningAutomationService.processReservationWebhook(
                reservation.reservation_id,
                'updated',
              );

              tasksUpdated++;
              this.logger.log(
                `🔄 Updated cleaning task ${existingTask.id} due date for reservation ${reservation.reservation_id}`,
              );
            }
          }
        } catch (error) {
          errors++;
          this.logger.error(
            `Failed to process active reservation ${reservation.reservation_id}:`,
            error.stack,
          );
        }
      }

      // Process cancelled reservations
      for (const reservation of cancelledReservations) {
        try {
          const existingTask =
            await this.cleaningAutomationService.findCleaningTaskForReservation(
              reservation.reservation_id,
            );

          if (existingTask && existingTask.status !== 'voided') {
            // Task exists but not voided - trigger cancellation handler
            await this.cleaningAutomationService.processReservationWebhook(
              reservation.reservation_id,
              'cancelled',
            );

            tasksVoided++;
            this.logger.log(
              `❌ Processed cancellation for task ${existingTask.id}, reservation ${reservation.reservation_id}`,
            );
          }
        } catch (error) {
          errors++;
          this.logger.error(
            `Failed to process cancelled reservation ${reservation.reservation_id}:`,
            error.stack,
          );
        }
      }

      const duration = ((Date.now() - startTime) / 1000).toFixed(2);
      const summary = {
        duration: `${duration}s`,
        activeChecked: activeReservations.length,
        cancelledChecked: cancelledReservations.length,
        created: tasksCreated,
        updated: tasksUpdated,
        voided: tasksVoided,
        errors,
      };

      this.logger.log(`✨ Cleaning task checker completed:`, summary);

      // Alert if many tasks were created (indicates webhook issues)
      if (tasksCreated > 10) {
        this.logger.warn(
          `⚠️ Created ${tasksCreated} missing cleaning tasks - investigate webhook reliability`,
        );
      }
    } catch (error) {
      this.logger.error('Fatal error in cleaning task checker:', error.stack);
    } finally {
      this.isRunning = false;
    }
  }

  /**
   * Queries active reservations from MySQL reservation_history database
   * Returns reservations that are:
   * - Status: 'active'
   * - Not archived (is_archived = '0')
   * - Checkout date in the future or today
   */
  private async getActiveReservations(): Promise<ReservationRow[]> {
    try {
      const query = `
        SELECT 
          reservation_id,
          property_id,
          date_from,
          date_to,
          is_archived,
          reservation_status
        FROM reservations
        WHERE reservation_status = 'active'
          AND date_to >= CURDATE()
          AND is_archived = '0'
        ORDER BY date_to ASC
      `;

      const [rows] = await this.dataSource.query(query);

      return rows || [];
    } catch (error) {
      this.logger.error('Failed to query active reservations:', error.stack);
      return [];
    }
  }

  /**
   * Queries recently cancelled reservations from MySQL
   * Returns reservations that were cancelled in the last 30 days
   * These need their cleaning tasks voided or updated
   */
  private async getRecentlyCancelledReservations(): Promise<ReservationRow[]> {
    try {
      const query = `
        SELECT 
          reservation_id,
          property_id,
          date_from,
          date_to,
          is_archived,
          reservation_status
        FROM reservations
        WHERE reservation_status = 'cancelled'
          AND date_to >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)
        ORDER BY date_to DESC
      `;

      const [rows] = await this.dataSource.query(query);

      return rows || [];
    } catch (error) {
      this.logger.error('Failed to query cancelled reservations:', error.stack);
      return [];
    }
  }

  /**
   * Manual trigger for testing/admin use
   * Can be called via controller endpoint
   */
  async runManualCheck(): Promise<{
    success: boolean;
    message: string;
    stats?: any;
  }> {
    if (this.isRunning) {
      return {
        success: false,
        message: 'Checker is already running',
      };
    }

    try {
      await this.checkAndCreateMissingCleaningTasks();
      return {
        success: true,
        message: 'Manual check completed successfully',
      };
    } catch (error) {
      return {
        success: false,
        message: `Manual check failed: ${error.message}`,
      };
    }
  }
}
