import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { IntelligenceTriggerService } from './intelligence-trigger.service';
import { TriggerEvent } from '../entities/intelligence-event-trigger.entity';

/**
 * Intelligence Event Listener Service
 *
 * This service automatically listens to ALL events in your application
 * and triggers the appropriate workflows based on your database configuration.
 *
 * 🎯 KEY BENEFIT: You never need to manually call trigger endpoints!
 *
 * How it works:
 * 1. Any service emits an event: eventEmitter.emit('review.negative', data)
 * 2. This service catches it automatically
 * 3. Finds matching triggers in database
 * 4. Executes workflows
 *
 * Add 100 triggers? Zero code changes needed! 🚀
 */
@Injectable()
export class IntelligenceEventService {
  private readonly logger = new Logger(IntelligenceEventService.name);

  constructor(
    private readonly intelligenceTriggerService: IntelligenceTriggerService,
  ) {
    this.logger.log(
      '🎧 IntelligenceEventService initialized and listening for events',
    );
  }

  /**
   * Automatically triggered when a negative review event is emitted
   * Usage: this.eventEmitter.emit('review.negative', { reservation_id: '123', rating: 3.5 })
   */
  @OnEvent('review.negative', { async: true })
  async handleNegativeReview(payload: any) {
    this.logger.log(
      `📢 Received event: review.negative for ${payload.reservation_id}`,
    );

    try {
      await this.intelligenceTriggerService.processEvent({
        event: TriggerEvent.REVIEW_NEGATIVE,
        data: payload,
      });
    } catch (error) {
      this.logger.error(`Error processing negative review event:`, error);
    }
  }

  /**
   * Automatically triggered when ANY review is created
   */
  @OnEvent('review.created', { async: true })
  async handleReviewCreated(payload: any) {
    this.logger.log(
      `📢 Received event: review.created for ${payload.reservation_id}`,
    );

    try {
      await this.intelligenceTriggerService.processEvent({
        event: TriggerEvent.REVIEW_CREATED,
        data: payload,
      });
    } catch (error) {
      this.logger.error(`Error processing review created event:`, error);
    }
  }

  /**
   * Automatically triggered when a reservation is created
   */
  @OnEvent('reservation.created', { async: true })
  async handleReservationCreated(payload: any) {
    this.logger.log(
      `📢 Received event: reservation.created for ${payload.reservation_id}`,
    );

    try {
      await this.intelligenceTriggerService.processEvent({
        event: TriggerEvent.RESERVATION_CREATED,
        data: payload,
      });
    } catch (error) {
      this.logger.error(`Error processing reservation created event:`, error);
    }
  }

  /**
   * Automatically triggered when check-in is today
   */
  @OnEvent('checkin.today', { async: true })
  async handleCheckinToday(payload: any) {
    this.logger.log(
      `📢 Received event: checkin.today for ${payload.reservation_id}`,
    );

    try {
      await this.intelligenceTriggerService.processEvent({
        event: TriggerEvent.CHECKIN_TODAY,
        data: payload,
      });
    } catch (error) {
      this.logger.error(`Error processing checkin today event:`, error);
    }
  }

  /**
   * Automatically triggered when checkout is today
   */
  @OnEvent('checkout.today', { async: true })
  async handleCheckoutToday(payload: any) {
    this.logger.log(
      `📢 Received event: checkout.today for ${payload.reservation_id}`,
    );

    try {
      await this.intelligenceTriggerService.processEvent({
        event: TriggerEvent.CHECKOUT_TODAY,
        data: payload,
      });
    } catch (error) {
      this.logger.error(`Error processing checkout today event:`, error);
    }
  }

  /**
   * Automatically triggered when a maintenance request is created
   */
  @OnEvent('maintenance.request', { async: true })
  async handleMaintenanceRequest(payload: any) {
    this.logger.log(`📢 Received event: maintenance.request`);

    try {
      await this.intelligenceTriggerService.processEvent({
        event: TriggerEvent.MAINTENANCE_REQUEST,
        data: payload,
      });
    } catch (error) {
      this.logger.error(`Error processing maintenance request event:`, error);
    }
  }

  /**
   * Automatically triggered when an emergency is reported
   */
  @OnEvent('emergency.reported', { async: true })
  async handleEmergencyReported(payload: any) {
    this.logger.log(`📢 Received event: emergency.reported`);

    try {
      await this.intelligenceTriggerService.processEvent({
        event: TriggerEvent.EMERGENCY_REPORTED,
        data: payload,
      });
    } catch (error) {
      this.logger.error(`Error processing emergency reported event:`, error);
    }
  }

  /**
   * Automatically triggered when a task becomes overdue
   */
  @OnEvent('task.overdue', { async: true })
  async handleTaskOverdue(payload: any) {
    this.logger.log(
      `📢 Received event: task.overdue for task ${payload.task_id}`,
    );

    try {
      await this.intelligenceTriggerService.processEvent({
        event: TriggerEvent.TASK_OVERDUE,
        data: payload,
      });
    } catch (error) {
      this.logger.error(`Error processing task overdue event:`, error);
    }
  }

  /**
   * Automatically triggered when a task is completed
   */
  @OnEvent('task.completed', { async: true })
  async handleTaskCompleted(payload: any) {
    this.logger.log(
      `📢 Received event: task.completed for task ${payload.task_id}`,
    );

    try {
      await this.intelligenceTriggerService.processEvent({
        event: TriggerEvent.TASK_COMPLETED,
        data: payload,
      });
    } catch (error) {
      this.logger.error(`Error processing task completed event:`, error);
    }
  }

  /**
   * Automatically triggered when a guest message is received
   */
  @OnEvent('guest.message', { async: true })
  async handleGuestMessage(payload: any) {
    this.logger.log(`📢 Received event: guest.message`);

    try {
      await this.intelligenceTriggerService.processEvent({
        event: TriggerEvent.GUEST_MESSAGE_RECEIVED,
        data: payload,
      });
    } catch (error) {
      this.logger.error(`Error processing guest message event:`, error);
    }
  }

  /**
   * Generic event handler - catches any intelligence.* events
   * This allows you to emit custom events without modifying this file
   */
  @OnEvent('intelligence.*', { async: true })
  async handleGenericIntelligenceEvent(eventName: string, payload: any) {
    this.logger.log(`📢 Received generic intelligence event: ${eventName}`);
    // You can add custom logic here for wildcard events
  }
}
