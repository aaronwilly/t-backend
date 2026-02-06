import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { keys } from 'src/configs/keys';
import { NotificationsService } from 'src/notifications/notifications.service';
import { PaymentsService } from 'src/payments/payments.service';
import {
  TaskCategory,
  TaskParent,
  TaskPriority,
} from 'src/tasks/entities/task.entity';
import { TasksService } from 'src/tasks/tasks.service';
import Stripe from 'stripe';
import { DataSource } from 'typeorm';

@Injectable()
export class WebhookService {
  private readonly logger = new Logger(WebhookService.name);
  private readonly stripe: Stripe;
  private readonly endpointSecret: string;
  private readonly paymentsService: PaymentsService;

  constructor(
    private configService: ConfigService,
    paymentsService: PaymentsService,
    @InjectDataSource() private dataSource: DataSource,
    private notificationService: NotificationsService,
    private tasksService: TasksService,
  ) {
    this.stripe = new Stripe(keys.stripeSecretKey);
    this.endpointSecret = keys.stripeWebhookSecret;
    this.paymentsService = paymentsService;
  }

  async verifyWebhook(
    rawBody: Buffer,
    signature: string,
  ): Promise<Stripe.Event> {
    try {
      return this.stripe.webhooks.constructEvent(
        rawBody,
        signature,
        this.endpointSecret,
      );
    } catch (error) {
      throw new Error(
        `Webhook signature verification failed: ${error.message}`,
      );
    }
  }

  async handleEvent(event: Stripe.Event): Promise<void> {
    // Process charge events
    if (event.data.object.object === 'charge') {
      await this.saveStripeLogs(
        event.data.object.id,
        'charge_event_received',
        event.data.object,
      );
      await this.handleChargeEvent(event);
      return;
    }

    if (event.data.object.object === 'review') {
      await this.saveStripeLogs(
        (event.data.object?.payment_intent as string) ??
          (event.data.object?.id as string),
        'review_event_received',
        event.data.object,
      );
      await this.handleReviewEvent(event);
      return;
    }

    if (event.data.object.object === 'invoice') {
      await this.saveStripeLogs(
        event.data.object.id,
        'payment_invoice_event_received',
        event.data.object,
      );
      await this.handleInvoiceEvent(event);
      return;
    }

    if (
      event.data.object.object === 'refund' &&
      ['cancelled', 'failed'].includes(
        event.data.object.status as Stripe.Refund['status'],
      )
    ) {
      await this.saveStripeLogs(
        event.data.object.id,
        'refund_event_received',
        event.data.object,
      );
      await this.handleRefundEvent(event);
      return;
    }

    if (event.data.object.object === 'dispute') {
      await this.saveStripeLogs(
        event.data.object.id,
        'dispute_event_received',
        event.data.object,
      );
      await this.handleDisputeEvent(event);
      return;
    }

    if (event.data.object.object === 'radar.early_fraud_warning') {
      await this.saveStripeLogs(
        (event.data.object as any)?.id || 'radar_early_fraud_warning',
        'radar_early_fraud_warning_received',
        event.data.object,
      );
      await this.handleRadarEarlyFraudWarningEvent(event);
      return;
    }
  }
  async handleRefundEvent(event: Stripe.Event) {
    const refund = event.data.object as Stripe.Refund;
    const { charge } = refund;
    const updatedCharge = await this.stripe.charges.retrieve(charge as string);

    const {
      id,
      amount,
      amount_refunded,
      customer,
      payment_intent,
      status,
      description,
      metadata,
      created,
      billing_details,
      outcome,
      currency,
      balance_transaction,
    } = updatedCharge;

    await this.handleChargeEvent({
      data: {
        object: {
          id,
          amount,
          amount_refunded,
          customer,
          payment_intent,
          status,
          description,
          metadata,
          created,
          billing_details,
          outcome,
          currency,
          balance_transaction,
        },
      },
    } as unknown as Stripe.Event);
  }

  private async handleReviewEvent(event: Stripe.Event): Promise<void> {
    try {
      const review = event.data.object as Stripe.Review;
      const { id: review_id, charge, open, closed_reason } = review;

      if (!charge) {
        this.logger.warn('Review event missing charge:', review_id);
        return;
      }

      const chargeId = typeof charge === 'string' ? charge : charge.id;

      // Create or update payment with review information (handles race condition)
      await this.upsertPaymentMinimal(chargeId, {
        review_id,
        open,
        closed_reason: closed_reason || null,
      });

      this.logger.log(
        `Updated payment ${chargeId} with review_id: ${review_id}, open: ${open}, closed_reason: ${closed_reason || 'null'}`,
      );

      await this.saveStripeLogs(chargeId, 'review_event_completed', {
        review_id,
        charge_id: chargeId,
        open,
        closed_reason,
      });
    } catch (error) {
      this.logger.error('Error handling review event:', error);
      await this.saveStripeLogs(
        (event.data.object as Stripe.Review).id,
        'review_event_failed',
        error,
      );
      throw error;
    }
  }

  /**
   * Creates or updates a minimal payment record with dispute/review information
   * This handles the race condition where dispute/review events arrive before charge events
   * @param chargeId The charge/payment ID
   * @param updates Object with fields to update (dispute_id, dispute_status, review_id, open, closed_reason)
   */
  private async upsertPaymentMinimal(
    chargeId: string,
    updates: {
      dispute_id?: string;
      dispute_status?: string;
      review_id?: string;
      open?: boolean;
      closed_reason?: string | null;
    },
  ): Promise<void> {
    const fieldNames: string[] = ['payment_id'];
    const fieldValues: any[] = [chargeId];
    const updateClauses: string[] = [];

    if (updates.dispute_id !== undefined) {
      fieldNames.push('dispute_id');
      fieldValues.push(updates.dispute_id);
      updateClauses.push('dispute_id = VALUES(dispute_id)');
    }
    if (updates.dispute_status !== undefined) {
      fieldNames.push('dispute_status');
      fieldValues.push(updates.dispute_status);
      updateClauses.push('dispute_status = VALUES(dispute_status)');
    }
    if (updates.review_id !== undefined) {
      fieldNames.push('review_id');
      fieldValues.push(updates.review_id);
      updateClauses.push('review_id = VALUES(review_id)');
    }
    if (updates.open !== undefined) {
      fieldNames.push('open');
      const openValue = updates.open ? 1 : 0;
      fieldValues.push(openValue);
      updateClauses.push('open = VALUES(open)');
    }
    if (updates.closed_reason !== undefined) {
      fieldNames.push('closed_reason');
      fieldValues.push(updates.closed_reason);
      updateClauses.push('closed_reason = VALUES(closed_reason)');
    }

    if (updateClauses.length === 0) {
      return; // Nothing to update
    }

    // Create minimal payment record if it doesn't exist, or update if it does
    // Using INSERT ... ON DUPLICATE KEY UPDATE
    const placeholders = fieldNames.map(() => '?').join(', ');
    const query = `
      INSERT INTO payments (${fieldNames.join(', ')})
      VALUES (${placeholders})
      ON DUPLICATE KEY UPDATE
        ${updateClauses.join(', ')}
    `;

    await this.dataSource.query(query, fieldValues);
  }

  private async handleDisputeEvent(event: Stripe.Event): Promise<void> {
    try {
      const dispute = event.data.object as Stripe.Dispute;
      const { id: dispute_id, status: dispute_status, charge } = dispute;

      if (!charge) {
        this.logger.warn('Dispute event missing charge:', dispute_id);
        return;
      }

      const chargeId = typeof charge === 'string' ? charge : charge.id;

      // Create or update payment with dispute information (handles race condition)
      await this.upsertPaymentMinimal(chargeId, {
        dispute_id,
        dispute_status,
      });

      this.logger.log(
        `Updated payment ${chargeId} with dispute_id: ${dispute_id}, dispute_status: ${dispute_status}`,
      );

      await this.saveStripeLogs(chargeId, 'dispute_event_completed', {
        dispute_id,
        dispute_status,
        charge_id: chargeId,
      });
    } catch (error) {
      this.logger.error('Error handling dispute event:', error);
      await this.saveStripeLogs(
        (event.data.object as Stripe.Dispute).id,
        'dispute_event_failed',
        error,
      );
      throw error;
    }
  }

  private async handleRadarEarlyFraudWarningEvent(
    event: Stripe.Event,
  ): Promise<void> {
    try {
      const earlyFraudWarning = event.data
        .object as Stripe.Radar.EarlyFraudWarning;
      const {
        id: warning_id,
        charge,
        actionable,
        fraud_type,
      } = earlyFraudWarning;

      if (!charge) {
        this.logger.warn(
          'Radar early fraud warning event missing charge:',
          warning_id,
        );
        return;
      }

      const chargeId = typeof charge === 'string' ? charge : charge.id;
      const fraudType = fraud_type || 'Unknown';

      // Format Slack message
      const slackMessage =
        `🚨 *Radar Early Fraud Warning* 🚨\n` +
        `*Charge ID:* ${chargeId}\n` +
        `*Warning ID:* ${warning_id}\n` +
        `*Fraud Type:* ${fraudType}\n` +
        `*Actionable:* ${actionable ? 'Yes' : 'No'}\n` +
        `*Stripe Dashboard:* https://dashboard.stripe.com/payments/${chargeId}\n\n` +
        `Please review this charge for potential fraud.`;

      await this.notificationService.sendMessageToChannel(
        slackMessage,
        'payment-notifications',
      );

      this.logger.log(
        `Sent Radar early fraud warning alert for charge ${chargeId}, fraud type: ${fraudType}`,
      );

      await this.saveStripeLogs(
        chargeId,
        'radar_early_fraud_warning_completed',
        {
          warning_id,
          charge_id: chargeId,
          fraud_type: fraudType,
          actionable,
        },
      );
    } catch (error) {
      this.logger.error(
        'Error handling Radar early fraud warning event:',
        error,
      );
      await this.saveStripeLogs(
        (event.data.object as Stripe.Radar.EarlyFraudWarning).id,
        'radar_early_fraud_warning_failed',
        error,
      );
      throw error;
    }
  }

  private async handleChargeEvent(event: Stripe.Event): Promise<void> {
    const charge = event.data.object as Stripe.Charge;

    const {
      id,
      amount,
      amount_refunded,
      customer,
      payment_intent,
      status,
      metadata,
      created,
      billing_details,
      outcome,
      currency,
      balance_transaction,
    } = charge;
    let { description } = charge;

    let localizedAmount = amount;
    let localizedAmountRefunded = amount_refunded;
    let localizedCurrency = currency;

    if (balance_transaction && currency !== 'usd') {
      const balanceTransaction = await this.stripe.balanceTransactions.retrieve(
        balance_transaction as string,
      );

      if (balanceTransaction && balanceTransaction.exchange_rate) {
        localizedAmount = amount * balanceTransaction.exchange_rate;
        localizedCurrency = balanceTransaction.currency;
        localizedAmountRefunded =
          amount_refunded * balanceTransaction.exchange_rate;
      }
    }

    if (outcome && outcome.type === 'manual_review') {
      const currency = charge.currency ? charge.currency.toUpperCase() : 'USD';

      const customerEmail =
        billing_details?.email || metadata?.customer_email || 'Unknown';

      const customerName =
        billing_details?.name || metadata?.customer_name || 'Unknown';

      const riskScore =
        typeof outcome.risk_score !== 'undefined'
          ? String(outcome.risk_score)
          : 'Unknown';

      const sellerMessage = outcome.seller_message || 'No message';

      const desc = description || 'No description';

      const amountFormatted = (amount || 0) / 100;

      const slackMessage =
        `🚨 *Manual Review Alert* 🚨\n` +
        `*Charge ID:* ${id}\n` +
        `*Amount:* ${currency} $${amountFormatted.toFixed(2)}\n` +
        `*Customer:* ${customerName} (${customerEmail})\n` +
        `*Description:* ${desc}\n` +
        `*Risk Score:* ${riskScore}\n` +
        `*Reason:* ${sellerMessage}\n` +
        `*Stripe Dashboard:* https://dashboard.stripe.com/payments/${id}\n\n` +
        `Please review this charge in the Stripe dashboard.`;

      await this.notificationService.sendMessageToChannel(
        slackMessage,
        'payment-notifications',
      );
    }

    const formattedAmount = localizedAmount / 100;
    const formattedAmountRefunded = localizedAmountRefunded / 100;
    const dateCreatedPayments = new Date(created * 1000);
    let userId: string | null = null;
    let email: string | null = billing_details?.email || null;

    if ((charge as any)?.invoice) {
      const invoiceData = await this.stripe.invoices.retrieve(
        (charge as any)?.invoice as string,
      );

      description = description + ' ,Invoice: ' + invoiceData.description;

      if (invoiceData.lines?.data?.length > 0) {
        invoiceData?.lines?.data?.forEach((line, i) => {
          if (line?.description) {
            description =
              description + ' ,LINE-Item ' + i + ': ' + line.description;
          }
        });
      }
    }

    if (customer && !email) {
      try {
        const stripeCustomer = await this.stripe.customers.retrieve(
          customer as string,
        );
        if (stripeCustomer && !stripeCustomer.deleted) {
          email = (stripeCustomer as Stripe.Customer).email;
        }
      } catch (error) {
        this.logger.warn(`Could not retrieve customer ${customer}:`, error);
      }
    }

    let reservationId = metadata?.reservation_id;
    if (metadata?.site_url && metadata.site_url.includes('hyatus.com')) {
      const orderId = metadata.order_id;
      if (orderId) {
        const permRes =
          await this.paymentsService.getReservationIdFromOrderId(orderId);

        if (permRes.success) {
          reservationId = permRes.reservationId;
        }
      }
    }

    if (!reservationId) {
      const { orders, reservations } =
        this.extractOrderAndReservationIds(description);

      if (orders.length > 0) {
        const data = await this.paymentsService.getReservationIdFromOrderId(
          orders[0],
        );
        reservationId = data?.reservationId ?? null;
      }

      if (reservations.length > 0) {
        reservationId = reservations[0];
      }
      if (!reservationId && orders.length <= 0) {
        const suggestions =
          await this.paymentsService.suggestReservationsByCharge(
            formattedAmount,
            dateCreatedPayments,
            email,
          );
        if (suggestions.length === 1) {
          reservationId = suggestions[0].reservation_id;
        }
        const levelOne = suggestions.filter(
          (s) => s.already_paid < s.chargeable_price,
        );

        let filtered = levelOne;
        if (levelOne.length > 1) {
          filtered = levelOne.filter(
            (s) => s.total_payments < s.chargeable_price,
          );
        }

        if (filtered.length > 1) {
          filtered = suggestions.filter(
            (s) => s.addons_owed > 0 && s.addons_owed >= formattedAmount,
          );
        }

        if (filtered && filtered.length === 1) {
          reservationId = filtered[0].reservation_id;
        }
      }
    }

    if (email) {
      const user_id = await this.paymentsService.getUserIDsByEmail(email);
      userId = user_id?.[0];
    }

    if (amount_refunded > 0) {
      try {
        const [parent] = await this.dataSource.query(
          `SELECT * FROM payments WHERE payment_id = ? && reservation_id = 'manual-split' LIMIT 1`,
          [id],
        );

        if (parent) {
          reservationId = parent.reservation_id;
          const children = await this.dataSource.query(
            `SELECT * FROM payments WHERE parent_id = ?`,
            [parent.payment_id],
          );

          for (const child of children) {
            await this.dataSource.query(
              `UPDATE payments SET amount_refunded = ? WHERE payment_id = ?`,
              [
                formattedAmountRefunded * (child.amount / parent.amount),
                child.payment_id,
              ],
            );
          }
        }
      } catch (error) {
        throw error;
      }
    }

    try {
      await this.paymentsService.insertOrUpdatePayment(
        id,
        customer as string,
        reservationId,
        status,
        formattedAmount,
        formattedAmountRefunded,
        email,
        dateCreatedPayments,
        description,
        userId,
        payment_intent as string,
        localizedCurrency as string,
      );
      await this.saveStripeLogs(id, 'charge_event_completed', {
        id,
        customer,
        reservationId,
        status,
        formattedAmount,
        formattedAmountRefunded,
        email,
        dateCreatedPayments,
        description,
        userId,
        payment_intent,
      });

      if (reservationId && customer) {
        await this.dataSource.query(
          `UPDATE perm_res 
            SET stripe_customer_id = ? 
            WHERE reservation_id = ? 
            AND (stripe_customer_id IS NULL OR stripe_customer_id = '')`,
          [customer, reservationId],
        );
      }
      if (reservationId && (charge as any)?.invoice) {
        await this.dataSource.query(
          `UPDATE invoices 
            SET reservation_id = ? 
            WHERE id = ? 
            AND (reservation_id IS NULL OR reservation_id = '')`,
          [reservationId, (charge as any).invoice],
        );
      }
    } catch (error) {
      this.logger.error(`Error processing charge ${charge.id}:`, error);
      await this.saveStripeLogs(charge.id, 'charge_event_failed', error);
      throw error;
    }
  }

  private async handleInvoiceEvent(event: Stripe.Event): Promise<void> {
    const invoice = event.data.object as Stripe.Invoice;
    try {
      await this.saveStripeLogs(
        invoice.id,
        'invoice_event_processing',
        invoice,
      );

      const {
        id,
        status,
        amount_due,
        amount_paid,
        amount_remaining,
        created,
        due_date,
        attempt_count,
        attempted,
        effective_at,
        metadata,
        currency,
      } = invoice;

      let { description } = invoice;

      const lines = invoice.lines.data;
      lines.forEach((line, i) => {
        description =
          description + ' ,LINE-Item ' + i + ': ' + line.description;
      });

      // Calculate amount_overpaid (if paid more than due)
      const amountOverpaid =
        amount_paid && amount_due ? Math.max(0, amount_paid - amount_due) : 0;

      // Convert amounts from cents to dollars
      const formattedAmountDue = (amount_due || 0) / 100;
      const formattedAmountPaid = (amount_paid || 0) / 100;
      const formattedAmountRemaining = (amount_remaining || 0) / 100;
      const formattedAmountOverpaid = amountOverpaid / 100;

      // Convert timestamps to Date objects (null if not provided)
      const createdDate = created ? new Date(created * 1000) : null;
      const dueDateObj = due_date ? new Date(due_date * 1000) : null;
      const effectiveAtObj = effective_at
        ? new Date(effective_at * 1000)
        : null;

      // Determine if invoice is closed
      const closed = ['paid', 'void', 'uncollectible'].includes(status) ? 1 : 0;

      // Determine if invoice is draft
      const draft = status === 'draft' ? 1 : 0;

      // Get reservation_id from metadata or try to extract from description
      let reservationId = metadata?.reservation_id || null;

      if (!reservationId && description) {
        const { reservations } =
          this.extractOrderAndReservationIds(description);
        if (reservations.length > 0) {
          reservationId = reservations[0];
        }
      }

      // Insert or update invoice
      await this.dataSource.query(
        `
      INSERT INTO invoices (
        id,
        reservation_id,
        status,
        closed,
        amount_due,
        amount_overpaid,
        amount_paid,
        amount_remaining,
        attempt_count,
        attempted,
        due_date,
        effective_at,
        draft,
        created,
        currency
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        reservation_id = VALUES(reservation_id),
        status = VALUES(status),
        closed = VALUES(closed),
        amount_due = VALUES(amount_due),
        amount_overpaid = VALUES(amount_overpaid),
        amount_paid = VALUES(amount_paid),
        amount_remaining = VALUES(amount_remaining),
        attempt_count = VALUES(attempt_count),
        attempted = VALUES(attempted),
        due_date = VALUES(due_date),
        effective_at = VALUES(effective_at),
        draft = VALUES(draft),
        created = VALUES(created),
        currency = VALUES(currency)
      `,
        [
          id,
          reservationId,
          status,
          closed,
          formattedAmountDue,
          formattedAmountOverpaid,
          formattedAmountPaid,
          formattedAmountRemaining,
          attempt_count || 0,
          attempted ? 1 : 0,
          dueDateObj,
          effectiveAtObj,
          draft,
          createdDate,
          currency,
        ],
      );

      await this.saveStripeLogs(id, 'invoice_event_completed', {
        id,
        reservationId,
        status,
        closed,
        formattedAmountDue,
        formattedAmountPaid,
        formattedAmountRemaining,
        formattedAmountOverpaid,
      });

      this.logger.log(`Successfully processed invoice ${id}`);
    } catch (error) {
      this.logger.error(`Error processing invoice event:`, error);
      await this.saveStripeLogs(invoice.id, 'invoice_event_failed', error);
      throw error;
    }
  }

  private extractOrderAndReservationIds(text: string): {
    orders: string[];
    reservations: string[];
  } {
    const ORDER_RE = /\border\b[\s:.,-]*#?\s*(\d{4,6})\b/gi; // Added the 'i' flag here
    const RESERVATION_LABELED_RE =
      /\breservation(?:\s*id)?\b[\s:HYPHEN]*#?\s*(\d{8,12})\b/gi;

    // 3. Free-standing reservation numbers – any 8- to 12-digit number that appears on its own
    const RESERVATION_FREE_RE = /\b(\d{8,12})\b/g;

    const orders: string[] = [];
    const reservations: string[] = [];

    // Extract orders using ORDER_RE
    let match: RegExpExecArray | null;
    while ((match = ORDER_RE.exec(text)) !== null) {
      orders.push(match[1]);
    }

    // Extract reservations using RESERVATION_LABELED_RE
    while ((match = RESERVATION_LABELED_RE.exec(text)) !== null) {
      reservations.push(match[1]);
    }

    // Extract free reservations using RESERVATION_FREE_RE and ensure no duplicates
    while ((match = RESERVATION_FREE_RE.exec(text)) !== null) {
      const rid = match[1];
      if (!reservations.includes(rid)) {
        reservations.push(rid);
      }
    }

    this.logger.log(`Orders: ${orders}`);
    this.logger.log(`Reservations: ${reservations}`);

    return { orders, reservations };
  }

  @Cron(CronExpression.EVERY_30_MINUTES, {
    name: 'Reprocess Unmatched Payments',
    timeZone: 'UTC',
  })
  async reprocessUnmatchedPaymentsJob(): Promise<void> {
    this.logger.log('Starting unmatched payments reprocessing');

    const rows: Array<{
      id: string;
      description: string | null;
      email: string | null;
      date_created_payments: Date;
      status: string;
      customer_id: string;
    }> = await this.dataSource.query(`
  SELECT 
    payment_id AS id,
    description,
    email,
    date_created_payments,
    customer_id,
    status
  FROM payments
  WHERE reservation_id IS NULL
  AND (
    date_created_payments >= DATE_SUB(NOW(), INTERVAL 2 DAY)
    OR last_modified_payments >= DATE_SUB(NOW(), INTERVAL 2 DAY)
  );
`);

    console.table(rows);

    for (const p of rows) {
      try {
        await this.tryAttachReservationForSavedPayment(
          p.id,
          p.description ?? '',
          p.email ?? null,
          p.date_created_payments,
          p?.status,
          p?.customer_id,
        );
      } catch (err) {
        this.logger.error(`Reprocess failed for payment ${p.id}`, err as any);
      }
    }

    this.logger.log('Finished unmatched payments reprocessing');
  }

  private async tryAttachReservationForSavedPayment(
    paymentId: string,
    description: string,
    email: string | null,
    dateCreatedPayments?: Date | string,
    status?: string,
    customer?: string,
  ): Promise<void> {
    const { orders, reservations } =
      this.extractOrderAndReservationIds(description);
    let reservationId;
    if (orders.length > 0) {
      const data = await this.paymentsService.getReservationIdFromOrderId(
        orders[0],
      );
      if (data.success) {
        reservationId = data.reservationId;
      }
    }
    console.log(`Reservation ID: ${reservationId} after filter 1`);
    if (reservations.length > 0) {
      reservationId = reservations[0];
    }
    console.log(`Reservation ID: ${reservationId} after filter 2`);
    if (!reservationId) {
      const suggestions =
        await this.paymentsService.suggestReservationsByPayment(paymentId);

      if (suggestions.length === 1) {
        reservationId = suggestions[0].reservation_id;
      }

      const levelOne = suggestions.filter(
        (s) => s.already_paid < s.chargeable_price,
      );

      console.log(`Reservation ID: ${reservationId} after filter 3 level 1`);
      let filtered = levelOne;
      if (levelOne.length > 1) {
        filtered = levelOne.filter(
          (s) => s.total_payments < s.chargeable_price,
        );
      }
      console.log(`Reservation ID: ${reservationId} after filter 3 level 2`);

      if (filtered && filtered.length === 1) {
        reservationId = filtered[0].reservation_id;
      }
    }
    console.log(`Reservation ID: ${reservationId} after filter 3`);
    if (reservationId) {
      await this.dataSource
        .createQueryBuilder()
        .update('payments')
        .set({ reservation_id: reservationId })
        .where('payment_id = :id', { id: paymentId })
        .execute();
      await this.saveStripeLogs(paymentId, 'cron_assigned_reservationId', {
        reservationId,
        paymentId,
        description,
      });

      if (reservationId && customer) {
        await this.dataSource.query(
          `UPDATE perm_res 
            SET stripe_customer_id = ? 
            WHERE reservation_id = ? 
            AND (stripe_customer_id IS NULL OR stripe_customer_id = '')`,
          [customer, reservationId],
        );
      }
    }
    if (
      !reservationId &&
      dateCreatedPayments &&
      orders.length > 0 &&
      status !== 'failed'
    ) {
      // Handle string or Date input
      const createdAt =
        typeof dateCreatedPayments === 'string'
          ? new Date(dateCreatedPayments?.replace(' ', 'T') + 'Z')
          : dateCreatedPayments;

      const now = new Date();
      const diffMinutes = (now.getTime() - createdAt.getTime()) / (1000 * 60);

      if (diffMinutes > 30) {
        const [existing] = await this.dataSource.query(
          `SELECT 1 FROM logs WHERE key_type = ? AND \`key\` = ? AND log_type = ? LIMIT 1`,
          ['payment_webhook', paymentId, 'cron_alert_no_reservationId'],
        );

        if (!existing) {
          const hyatusOrder = await this.fetchHyatusOrder(orders[0]);

          const hyatusLine = hyatusOrder
            ? `Hyatus Order ${hyatusOrder.order_id} status ${hyatusOrder.status}`
            : 'Hyatus order not found';
          await this.saveStripeLogs(paymentId, 'cron_alert_no_reservationId', {
            paymentId,
            createdAt,
            minutesSince: diffMinutes.toFixed(2),
          });

          await this.notificationService.sendMessageToChannel(
            `:rotating_light: URGENT: NO RESERVATIONS FOUND for ${paymentId} after ${Math.round(diffMinutes)} minutes for ${orders[0]}!\n` +
              `🔗 [View in Stripe](https://dashboard.stripe.com/payments/${paymentId})\n` +
              hyatusLine,
            'payment-notifications',
          );

          await this.tasksService.createTask({
            priority: TaskPriority.URGENT,
            subcategory: 'System Error',
            category: TaskCategory.QUICK_ALERT,
            task_parent: TaskParent.MULTIUNIT,
            description:
              ` NO RESERVATIONS FOUND for ${paymentId} after ${Math.round(diffMinutes)} minutes for Order ID ${orders[0]}!\n` +
              `🔗 [View in Stripe](https://dashboard.stripe.com/payments/${paymentId})\n`,
            name: `NO RESERVATIONS FOUND for ${paymentId} after ${Math.round(diffMinutes)} minutes for Order ID ${orders[0]}`,
            due_date: new Date().toISOString(),
            link_id: null,
            assigned_user_id: null,
            start_date: new Date().toISOString(),
          });
        }
      }
    }

    // Optional user linking pass if helpful later
    if (email) {
      try {
        const userIds = await this.paymentsService.getUserIDsByEmail(email);
        const userId = userIds?.[0];
        if (userId) {
          await this.dataSource
            .createQueryBuilder()
            .update('payments')
            .set({ user_id: userId })
            .where('payment_id = :id', { id: paymentId })
            .execute();
        }
      } catch (error) {
        await this.saveStripeLogs(paymentId, 'cron_failed_assignment', error);
      }
    }
  }

  async saveStripeLogs(
    chargeId: string,
    log_type: string,
    data: any,
    comments?: string,
  ) {
    try {
      await this.dataSource.query(
        `INSERT INTO logs (key_type, \`key\`, log_type, data, date) VALUES (?, ?, ?, ?, ?)`,
        [
          'payment_webhook',
          chargeId,
          log_type,
          JSON.stringify({ ...data, default_comments: comments }),
          new Date(),
        ],
      );
    } catch (error) {
      console.error('Failed to log reservation modification:', error);
    }
  }

  private formatDate(d: Date) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  async fetchHyatusOrder(orderId: string | number) {
    const now = new Date();
    const to = new Date();
    to.setDate(now.getDate() + 10);
    now.setDate(now.getDate() - 10);

    const url = `https://www.hyatus.com/wp-admin/admin-ajax.php?action=hyatus_get_orders&token=hyatus-get-orders&hyatus-get-orders&date_from=${this.formatDate(now)}&date_to=${this.formatDate(to)}`;

    const res = await fetch(url);
    const data = await res.json();
    const orders = data?.data ?? [];
    return orders.find((o: any) => String(o.order_id) === String(orderId));
  }

  async handleManualChargeFetch(chargeId: string) {
    const charge = await this.stripe.charges.retrieve(chargeId);
    const {
      id,
      amount,
      amount_refunded,
      status,
      currency,
      balance_transaction,
    } = charge;

    let localizedAmount = amount;
    let localizedAmountRefunded = amount_refunded;
    let localizedCurrency = currency;

    if (balance_transaction && currency !== 'usd') {
      const balanceTransaction = await this.stripe.balanceTransactions.retrieve(
        balance_transaction as string,
      );

      if (balanceTransaction && balanceTransaction.exchange_rate) {
        localizedAmount = amount * balanceTransaction.exchange_rate;
        localizedCurrency = balanceTransaction.currency;
        localizedAmountRefunded =
          amount_refunded * balanceTransaction.exchange_rate;
      }
    }
    const formattedAmount = localizedAmount / 100;
    const formattedAmountRefunded = localizedAmountRefunded / 100;

    const res = await this.dataSource.query(
      `UPDATE payments SET status = ?, amount = ?, amount_refunded = ?, currency = ? WHERE payment_id = ?`,
      [status, formattedAmount, formattedAmountRefunded, localizedCurrency, id],
    );
    return res;
  }

  async backfillChargesWithoutReservationOverwrite(
    from: Date | string,
    to: Date | string,
  ) {
    const toUnix = (d: Date | string) =>
      Math.floor((typeof d === 'string' ? new Date(d) : d).getTime() / 1000);

    const created: any = {
      gte: toUnix(this.formatDate(new Date(from) as Date)),
      lte: toUnix(this.formatDate(new Date(to) as Date)),
    };

    console.log(
      created,
      this.formatDate(new Date(from) as Date),
      this.formatDate(new Date(to) as Date),
    );

    let starting_after: string | undefined;
    let totalFetched = 0;
    let totalInserted = 0;
    let totalFailed = 0;

    do {
      const page = await this.stripe.charges.list({
        limit: 100,
        created,
        expand: ['data.balance_transaction'],
        starting_after,
      });

      totalFetched += page.data.length;

      for (const charge of page.data) {
        try {
          const {
            id,
            customer,
            status,
            description,
            metadata,
            amount,
            amount_refunded,
            created,
            billing_details,
            currency,
            payment_intent,
            balance_transaction,
          } = charge;

          console.table(charge.billing_details);

          let localizedAmount = amount;
          let localizedAmountRefunded = amount_refunded;
          let localizedCurrency = currency;

          if (balance_transaction && currency !== 'usd') {
            const tx = charge.balance_transaction as Stripe.BalanceTransaction;
            if (tx && tx.exchange_rate) {
              localizedAmount = amount * tx.exchange_rate;
              localizedCurrency = tx.currency;
              localizedAmountRefunded = amount_refunded * tx.exchange_rate;
            }
          }

          const formattedAmount = localizedAmount / 100;
          const formattedRefunded = localizedAmountRefunded / 100;
          const dateCreated = new Date(created * 1000);
          const email =
            billing_details?.email || metadata?.customer_email || null;

          await this.dataSource.query(
            `
          INSERT INTO payments (
            payment_id,
            customer_id,
            status,
            amount,
            amount_refunded,
            email,
            date_created_payments,
            description,
            payment_intent,
            currency
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            customer_id = VALUES(customer_id),
            status = VALUES(status),
            amount = VALUES(amount),
            amount_refunded = VALUES(amount_refunded),
            email = VALUES(email),
            date_created_payments = VALUES(date_created_payments),
            description = VALUES(description),
            payment_intent = VALUES(payment_intent),
            currency = VALUES(currency)
          `,
            [
              id,
              customer,
              status,
              formattedAmount,
              formattedRefunded,
              email,
              dateCreated,
              description,
              payment_intent,
              localizedCurrency,
            ],
          );

          await this.saveStripeLogs(id, 'backfill_inserted', {
            id,
            dateCreated,
            status,
          });
          totalInserted++;
        } catch (err) {
          totalFailed++;
          this.logger.error('Backfill failed for charge', err);
          await this.saveStripeLogs('backfill_error', 'error', err);
        }
      }

      starting_after = page.data.length
        ? page.data[page.data.length - 1].id
        : undefined;

      if (!page.has_more) break;
    } while (true);

    const summary = {
      fetched: totalFetched,
      inserted: totalInserted,
      failed: totalFailed,
      from,
      to,
    };
    await this.saveStripeLogs('backfill_summary', 'completed', summary);
    return summary;
  }

  async getInvoices() {
    let number = 0;
    let invoices = { data: [], has_more: false };
    let starting_after: string | undefined;
    const idRes = [];
    do {
      invoices = await this.stripe.invoices.list({ starting_after });
      invoices.data.forEach(async (invoice) => {
        const {
          id,
          status,
          amount_due,
          amount_paid,
          amount_remaining,
          created,
          due_date,
          attempt_count,
          attempted,
          effective_at,
          metadata,
          lines,
          currency,
        } = invoice;
        let { description } = invoice;

        lines.data?.map((line, i) => {
          description =
            description + ' ,LINE-Item ' + i + ': ' + line.description;
        });

        // Calculate amount_overpaid (if paid more than due)
        const amountOverpaid =
          amount_paid && amount_due ? Math.max(0, amount_paid - amount_due) : 0;

        // Convert amounts from cents to dollars
        const formattedAmountDue = (amount_due || 0) / 100;
        const formattedAmountPaid = (amount_paid || 0) / 100;
        const formattedAmountRemaining = (amount_remaining || 0) / 100;
        const formattedAmountOverpaid = amountOverpaid / 100;

        // Convert timestamps to Date objects (null if not provided)
        const createdDate = created ? new Date(created * 1000) : null;
        const dueDateObj = due_date ? new Date(due_date * 1000) : null;
        const effectiveAtObj = effective_at
          ? new Date(effective_at * 1000)
          : null;

        // Determine if invoice is closed
        const closed = ['paid', 'void', 'uncollectible'].includes(status)
          ? 1
          : 0;

        // Determine if invoice is draft
        const draft = status === 'draft' ? 1 : 0;

        // Get reservation_id from metadata or try to extract from description
        let reservationId = metadata?.reservation_id || null;

        if (!reservationId && description) {
          const { reservations } =
            this.extractOrderAndReservationIds(description);
          if (reservations.length > 0) {
            reservationId = reservations[0];
          }
        }

        console.log('reservationId', reservationId, '-', id);
        idRes.push({ [id]: reservationId, description: description });

        // Insert or update invoice
        await this.dataSource.query(
          `
        INSERT INTO invoices (
          id,
          reservation_id,
          status,
          closed,
          amount_due,
          amount_overpaid,
          amount_paid,
          amount_remaining,
          attempt_count,
          attempted,
          due_date,
          effective_at,
          draft,
          created,
          currency
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          reservation_id = VALUES(reservation_id),
          status = VALUES(status),
          closed = VALUES(closed),
          amount_due = VALUES(amount_due),
          amount_overpaid = VALUES(amount_overpaid),
          amount_paid = VALUES(amount_paid),
          amount_remaining = VALUES(amount_remaining),
          attempt_count = VALUES(attempt_count),
          attempted = VALUES(attempted),
          due_date = VALUES(due_date),
          effective_at = VALUES(effective_at),
          draft = VALUES(draft),
          created = VALUES(created),
          currency = VALUES(currency)
        `,
          [
            id,
            reservationId,
            status,
            closed,
            formattedAmountDue,
            formattedAmountOverpaid,
            formattedAmountPaid,
            formattedAmountRemaining,
            attempt_count || 0,
            attempted ? 1 : 0,
            dueDateObj,
            effectiveAtObj,
            draft,
            createdDate,
            currency,
          ],
        );
      });
      const last = invoices?.data[invoices?.data.length - 1];
      starting_after = last?.id;
      number += invoices?.data.length;
    } while (invoices?.has_more);
    return { number, idRes };
  }

  async markPaymentInvoices() {
    const invoices = await this.dataSource.query(`
    SELECT i.id, i.reservation_id
    FROM invoices i
    WHERE i.reservation_id IS NULL
    Limit 1000
  `);

    console.table(invoices);
    let charge;

    for (const invoice of invoices) {
      const invoiceStripe = await this.stripe.invoices.retrieve(invoice.id, {
        expand: ['payment_intent', 'payments'],
      });
      const pi = invoiceStripe?.payments?.data?.[0]?.payment
        ?.payment_intent as string;

      if (pi) {
        const pires = await this.stripe?.paymentIntents?.retrieve(pi);
        charge = pires?.latest_charge;

        console.log(charge);

        if (charge) {
          const [reservation_id] = await this.dataSource.query(
            `
          SELECT reservation_id
          FROM payments
          WHERE payment_id = ? AND reservation_id IS NOT NULL
          LIMIT 1
        `,
            [charge],
          );
          console.log(reservation_id, invoice.id, charge);
          if (reservation_id) {
            await this.dataSource.query(
              `
            UPDATE invoices
            SET reservation_id = ?
            WHERE id = ? AND reservation_id IS NULL
          `,
              [reservation_id?.reservation_id, invoice.id],
            );
          }
        }
      }
    }

    return charge;
  }
}
