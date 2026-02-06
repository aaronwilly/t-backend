import {
  Controller,
  Post,
  Body,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBody } from '@nestjs/swagger';
import { CheckoutCleaningAutomationService } from '../services/checkout-cleaning-automation.service';

class ReservationWebhookDto {
  reservationId: string;
  action: 'created' | 'updated' | 'cancelled';
}

/**
 * Webhook controller for reservation events
 * Single endpoint that receives reservationId + action
 */
@ApiTags('Cleaning Automation Webhooks')
@Controller('webhooks/cleaning')
export class CleaningWebhookController {
  private readonly logger = new Logger(CleaningWebhookController.name);

  constructor(
    private readonly cleaningAutomationService: CheckoutCleaningAutomationService,
  ) {}

  /**
   * Universal webhook endpoint for all reservation events
   * Handles creation, updates, cancellations, extensions
   *
   * POST /webhooks/cleaning/reservation
   * Body: {
   *   "reservationId": "12345",
   *   "action": "created" | "updated" | "cancelled"
   * }
   */
  @Post('reservation')
  @ApiOperation({ summary: 'Handle reservation event' })
  @ApiResponse({
    status: 200,
    description: 'Cleaning task processed successfully',
  })
  @ApiResponse({ status: 400, description: 'Invalid request data' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        reservationId: { type: 'string', example: '12345' },
        action: {
          type: 'string',
          enum: ['created', 'updated', 'cancelled'],
          example: 'created',
        },
      },
      required: ['reservationId', 'action'],
    },
  })
  async handleReservationWebhook(@Body() body: ReservationWebhookDto) {
    const { reservationId, action } = body;

    if (!reservationId || !action) {
      throw new BadRequestException(
        'Missing required fields: reservationId and action',
      );
    }

    if (!['created', 'updated', 'cancelled'].includes(action)) {
      throw new BadRequestException(
        'Invalid action. Must be: created, updated, or cancelled',
      );
    }

    this.logger.log(
      `📥 Webhook received: reservation-${action} for ${reservationId}`,
    );

    try {
      const taskId =
        await this.cleaningAutomationService.processReservationWebhook(
          reservationId,
          action,
        );

      return {
        success: true,
        message: `Cleaning task processed for action: ${action}`,
        action,
        taskId,
        reservationId,
      };
    } catch (error) {
      this.logger.error(
        `Failed to process ${action} webhook for ${reservationId}:`,
        error.stack,
      );

      return {
        success: false,
        message: error.message,
        action,
        reservationId,
      };
    }
  }
}
