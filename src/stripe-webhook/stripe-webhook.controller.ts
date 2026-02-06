import {
  Controller,
  Post,
  Headers,
  HttpStatus,
  HttpException,
  Logger,
  RawBodyRequest,
  Req,
  Param,
  Body,
  Get,
} from '@nestjs/common';
import { WebhookService } from './stripe-webhook.service';
import { NotificationsService } from 'src/notifications/notifications.service';
import { BackfillDto } from './dto/stripe-webhook.dto';

@Controller('stripe-webhook')
export class WebhookController {
  private readonly logger = new Logger(WebhookController.name);

  constructor(
    private readonly webhookService: WebhookService,
    private notificationService: NotificationsService,
  ) {}

  @Post()
  async handleStripeWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature: string,
  ) {
    const rawBody = req.rawBody;
    console.log('rawBody', rawBody);
    try {
      const event = await this.webhookService.verifyWebhook(rawBody, signature);

      this.logger.log(`Received event: ${event.type}`);

      await this.webhookService.handleEvent(event);

      return { received: true };
    } catch (error) {
      this.logger.error('Webhook handling failed:', error.message);
      await this.notificationService.sendMessageToChannel(
        `:rotating_light: URGENT: STRIPE WEBHOOK FAILURE requires immediate assignment for ${error.message}!`,
        'payment-notifications',
      );
      throw new HttpException(
        `Webhook Error: ${error.message}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @Post('/charge/:chargeId')
  async handleManualChargeFetch(@Param('chargeId') chargeId: string) {
    return await this.webhookService.handleManualChargeFetch(chargeId);
  }

  @Post('/backfill')
  async handleBackfill(@Body() body: BackfillDto) {
    const { from, to } = body;

    if (!from || !to) {
      throw new HttpException(
        'Both "from" and "to" dates are required in the body.',
        HttpStatus.BAD_REQUEST,
      );
    }

    try {
      this.logger.log(`Starting Stripe charge backfill from ${from} to ${to}`);
      const result =
        await this.webhookService.backfillChargesWithoutReservationOverwrite(
          from,
          to,
        );
      this.logger.log(
        `Backfill completed successfully: ${JSON.stringify(result)}`,
      );
      return {
        success: true,
        message: 'Backfill completed successfully',
        result,
      };
    } catch (error) {
      this.logger.error('Backfill operation failed:', error);
      throw new HttpException(
        `Backfill failed: ${error.message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('/get-invoices')
  async getInvoices() {
    return await this.webhookService.getInvoices();
  }
  @Get('/mark-payment-invoices')
  async markPaymentInvoices() {
    return await this.webhookService.markPaymentInvoices();
  }
}
