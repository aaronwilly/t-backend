import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtSimplifiedGuard } from 'src/reservation-history/auth/jwt-simplified.guard';
import { PaymentsService } from './payments.service';
import { RentalsUnitedAlreadyPaidService } from 'src/rentals-united/rentals-united-already-paid.service';
import {
  DeleteReservationAddonDto,
  FindPaymentsDto,
  GetChargeRefundSummaryDto,
  GetInvoiceLineItemDto,
  PaymentFilterDto,
  SaveReservationAddonDto,
  SendReminderInvoiceDto,
  SplitReservationDto,
  SuggestReservationDto,
  SuggestReservationForInvoiceDto,
  UpdateAddonIdForPaymentDto,
  UpdateAlreadyPaidForReservationDto,
  UpdateInvoiceReservationIdDto,
  UpdateReservationAddonDto,
  UpdateReservationIdForPaymentDto,
} from './dto/payments.dto';
import { CreateInvoiceDto } from './dto/invoice.dto';
import { GetUser } from 'src/decorators/get-user.decorator';

@Controller('payments')
@UseGuards(JwtSimplifiedGuard)
export class PaymentsController {
  constructor(
    private readonly svc: PaymentsService,
    private readonly ruAlreadyPaidService: RentalsUnitedAlreadyPaidService,
  ) {}

  @Get('due')
  findAll(@Query() filterDto: PaymentFilterDto) {
    return this.svc.findAll(filterDto);
  }

  @Get('suggest')
  suggestReservationsByPayment(@Query() query: SuggestReservationDto) {
    return this.svc.reservationsAndSuggestReservationsByPayment(query);
  }

  @Get('all')
  getPayments(@Query() params: FindPaymentsDto) {
    return this.svc.getPayments(params);
  }

  @Get('all-invoices')
  getInvoices(@Query() params: FindPaymentsDto) {
    return this.svc.getInvoices(params);
  }

  @Get('invoice-details')
  getInvoiceLineItems(@Query() params: GetInvoiceLineItemDto) {
    return this.svc.getInvoiceLineItems(params.id);
  }

  @Post('finalize-invoice')
  finalizeInvoice(@Body() body: GetInvoiceLineItemDto) {
    return this.svc.finalizeInvoice(body.id);
  }

  @Post('void-invoice')
  voidInvoice(@Body() body: GetInvoiceLineItemDto) {
    return this.svc.voidInvoice(body.id);
  }

  @Post('update-invoice-reservation-id')
  updateInvoiceReservationId(@Body() body: UpdateInvoiceReservationIdDto) {
    return this.svc.updateInvoiceReservationId(body.invoiceId, body.reservationId);
  }

  @Get('suggest-invoice')
  suggestReservationsForInvoice(@Query() query: SuggestReservationForInvoiceDto) {
    return this.svc.suggestReservationsForInvoice(query);
  }

  @Patch('update-paid-amount/:reservationId')
  async updateReservationPaidAmount(
    @Param('reservationId') reservationId: string,
    @Body() body: UpdateAlreadyPaidForReservationDto,
    @GetUser() user,
  ) {
    // FIXED: Now uses centralized RU service instead of direct DB updates
    const result = await this.ruAlreadyPaidService.updateAlreadyPaidThroughRU(
      reservationId,
      body.amount,
      undefined, // apiKeyId will be retrieved from reservation
      'payment_due_page',
      'payments-due-page',
      user.email,
    );

    return {
      success: result.success,
      message: result.message,
      reservationId: reservationId,
      shouldWaitForWebhook: result.shouldWaitForWebhook,
      ruStatus: result.ruStatus,
    };
  }

  @Post('update-reservation-id')
  updateReservationIdForPayment(
    @Body() query: UpdateReservationIdForPaymentDto,
  ) {
    return this.svc.updateReservationIdForPayment(
      query.paymentId,
      query.reservationId,
    );
  }

  @Post('create-invoice')
  createInvoiceForPayment(@Body() createInvoiceDto: CreateInvoiceDto) {
    return this.svc.createInvoiceForPayment(createInvoiceDto);
  }

  @Get('charge-details')
  getChargeRefundSummary(@Query() params: GetChargeRefundSummaryDto) {
    return this.svc.getChargeRefundSummary(params.chargeId);
  }

  @Get('get-addons')
  getAddonServices() {
    return this.svc.getAddonServices();
  }

  @Post('save-addon')
  async saveReservationAddon(@Body() body: SaveReservationAddonDto) {
    return this.svc.saveReservationAddon(body);
  }

  @Post('update-addon')
  async updateReservationAddon(@Body() body: UpdateReservationAddonDto) {
    return this.svc.updateReservationAddon(body);
  }

  @Post('delete-addon')
  async deleteReservationAddon(@Body() body: DeleteReservationAddonDto) {
    return this.svc.deleteReservationAddon(body.id);
  }

  @Post('split-payment')
  async splitPayment(@Body() body: SplitReservationDto) {
    return this.svc.splitPayment(body);
  }

  @Get('get-addons/:reservationId')
  async getAddonsByReservation(@Param('reservationId') reservationId: string) {
    return this.svc.getAddonsByReservation(reservationId);
  }

  @Post('update-addon-id')
  updateaddonIdForPayment(@Body() query: UpdateAddonIdForPaymentDto) {
    return this.svc.updateAddonIdForPayment(query.paymentId, query.addonId);
  }

  @Post('send-invoice-reminder')
  sendReminderInvoice(@Body() query: SendReminderInvoiceDto) {
    return this.svc.sendReminderInvoice(query.invoiceId, query.reservationId);
  }
}
