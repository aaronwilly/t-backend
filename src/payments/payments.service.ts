import { forwardRef, Inject, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';

import { UsersService } from 'src/users/users.service';
import { DataSource } from 'typeorm';
import {
  FindPaymentsDto,
  PaymentFilterDto,
  SaveReservationAddonDto,
  SplitReservationDto,
  SuggestReservationDto,
  SuggestReservationForInvoiceDto,
  UpdateReservationAddonDto,
} from './dto/payments.dto';
import Stripe from 'stripe';
import { CreateInvoiceDto } from './dto/invoice.dto';
import { keys } from 'src/configs/keys';
import { firstValueFrom } from 'rxjs';
import { HttpService } from '@nestjs/axios';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  private readonly stripe: Stripe;

  constructor(
    @Inject(forwardRef(() => UsersService))
    private userService: UsersService,
    @InjectDataSource() private dataSource: DataSource,
    private readonly httpService: HttpService,
  ) {
    this.stripe = new Stripe(keys.stripeSecretKey);
  }

  /**
   * Utility: Convert cents to dollars
   */
  centsToDollars(cents: number): number {
    return cents / 100;
  }
  dollarsToCents(dollars: number): number {
    return Math.round(dollars * 100);
  }

  private formatDate(d: Date) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  async findAll(filters: PaymentFilterDto = {}) {
    // const { page = 1, limit = 30 } = filters;
    // const offset = (page - 1) * limit;
    let ids = [];
    const baseWhereConditions: string[] = [];
    console.log(filters.channelName, 'channelName');

    const owedCondition = !filters?.owedOnly ? '> 1' : '< -1';

    const cancelWhereWithOwed = !filters?.owedOnly
      ? `((r.cancellation_fee - r.already_paid) <> 0 AND r.cancellation_fee_refund_approval <> 0)`
      : `((r.cancellation_fee - r.already_paid) <> 0 AND r.cancellation_fee_refund_approval <> 0)`;

    // Subquery for already paid check
    if (filters.alreadyPaidCheck) {
      const results = await this.dataSource.query(`
      SELECT 
        r.reservation_id,
        r.already_paid,
        COALESCE(SUM(p.net_amount), 0) AS total_net_amount
      FROM reservations r
      LEFT JOIN payments p 
        ON r.reservation_id = p.reservation_id AND p.status = 'succeeded'
      WHERE r.channel_name = 'Hyatus.co'
      GROUP BY r.reservation_id, r.already_paid
      HAVING NOT (
        (COALESCE(r.already_paid, 0) = 0 AND COALESCE(SUM(p.net_amount), 0) = 0) OR
        (ABS(COALESCE(r.already_paid, 0) - COALESCE(SUM(p.net_amount), 0)) < 1)
      );
    `);

      ids = results.map((row: any) => row.reservation_id);
    }

    const alreadyPaidId =
      ids.length > 0
        ? `OR ( r.reservation_id IN (${ids.map((id) => `'${id}'`).join(', ')}) )`
        : '';

    baseWhereConditions.push(`(
    ( r.reservation_status = 'active' AND 
      ( ((r.chargeable_price - r.already_paid) ${owedCondition})) OR 
       (SELECT SUM(owed) FROM reservations_addons WHERE reservation_id = r.reservation_id) <> 0 ) OR
       ((r.chargeable_price - r.already_paid) < -1 AND r.cancellation_fee_refund_approval <> 0 ) OR
    ( r.reservation_status = 'cancelled' AND ${cancelWhereWithOwed} )
    ${alreadyPaidId}
  )`);

    // Dynamic filters
    if (filters.building) {
      baseWhereConditions.push(`aa.building = '${filters.building}'`);
    }

    if (filters.vehicleType) {
      baseWhereConditions.push(`pr.vehicle_type = '${filters.vehicleType}'`);
    }

    if (filters.multiunitId) {
      baseWhereConditions.push(`aa.multiunit_id = '${filters.multiunitId}'`);
    }

    if (filters.customerName) {
      baseWhereConditions.push(`
      (
        LOWER(CONCAT(r.name, " ", r.sur_name)) LIKE LOWER('%${filters.customerName}%') OR
        LOWER(r.name) LIKE LOWER('%${filters.customerName}%') OR
        LOWER(r.sur_name) LIKE LOWER('%${filters.customerName}%') OR
        LOWER(r.email) LIKE LOWER('%${filters.customerName}%') OR
        LOWER(r.phone) LIKE LOWER('%${filters.customerName}%') OR
        LOWER(r.channel_name) LIKE LOWER('%${filters.customerName}%') OR
        LOWER(aa.multiunit_id) LIKE LOWER('%${filters.customerName}%') OR
        LOWER(aa.building) LIKE LOWER('%${filters.customerName}%') OR
        LOWER(aa.internal_name) LIKE LOWER('%${filters.customerName}%') OR 
        LOWER(CAST(r.reservation_id AS CHAR)) LIKE LOWER('%${filters.customerName}%')
      )
    `);
    }

    if (filters.reservationId) {
      baseWhereConditions.push(`r.reservation_id = '${filters.reservationId}'`);
    }

    if (filters.channelName) {
      typeof filters.channelName === 'string'
        ? (filters.channelName = [filters.channelName])
        : filters.channelName;

      baseWhereConditions.push(
        `r.channel_name IN (${filters.channelName?.map((cn) => `'${cn}'`).join(', ')})`,
      );
    }

    if (filters.dateFrom) {
      baseWhereConditions.push(`r.date_to >= '${filters.dateFrom}'`);
    }

    if (filters.dateTo) {
      baseWhereConditions.push(`r.date_to <= '${filters.dateTo}'`);
    }

    const whereClause =
      baseWhereConditions.length > 0
        ? 'WHERE ' + baseWhereConditions.join(' AND ')
        : '';

    // Total count query
    //   const countQuery = `
    //   SELECT COUNT(DISTINCT r.reservation_id) AS total
    //   FROM apartment_attributes AS aa
    //   INNER JOIN reservations AS r ON aa.internal_name = r.property_id
    //   INNER JOIN perm_res AS pr ON r.reservation_id = pr.reservation_id
    //   ${whereClause}
    // `;

    // const [{ total }] = await this.dataSource.query(countQuery);

    // Main paginated query
    const query = `
    SELECT DISTINCT
      aa.multiunit_id, 
      aa.internal_name, 
      aa.building, 
      pr.vehicle_type, 
      pr.hyatus_order_id, 
      pr.payment_link, 
      pr.reservation_id, 
      pr.stripe_customer_id, 
      pr.notes,
      r.reservation_id, 
      r.date_from, 
      r.date_to, 
      r.name, 
      r.sur_name, 
      r.email, 
      r.phone, 
      r.reservation_status, 
      r.chargeable_price, 
      r.already_paid, 
      r.payment_schedule,
      r.channel_name,
      r.cancellation_fee,
      r.cancelled_on,
      r.cancellation_fee_refund_approval,
      -- Aggregate addons
      (
        SELECT JSON_ARRAYAGG(
          JSON_OBJECT(
            'id', ra2.id,
            'cost', ra2.cost,
            'service_name', a.name,
            'charged', ra2.charged,
            'owed', ra2.owed,
            'due_date', ra2.due_date,
            'notes', ra2.service_details
          )
        )
        FROM reservations_addons ra2 
        INNER JOIN addons a ON ra2.service_id = a.idaddons
        WHERE ra2.reservation_id = r.reservation_id
      ) as addons, 
       -- Aggregate comments
      (
        SELECT JSON_ARRAYAGG(
          JSON_OBJECT(
            'id', tc.id,
            'user_email', tc.user_email,
            'content', tc.content
          )
        )
        FROM task_comments tc
        WHERE tc.link_id = r.reservation_id
      ) as comments,
      -- Aggregate payments
      (
        SELECT JSON_ARRAYAGG(
          JSON_OBJECT(
            'payment_id', p2.payment_id,
            'reservation_id', p2.reservation_id,
            'status', p2.status,
            'amount', p2.amount,
            'amount_refunded', p2.amount_refunded,
            'net_amount', p2.net_amount,
            'processor', p2.processor,
            'date_created', p2.date_created_payments,
            'last_modified', p2.last_modified_payments,
            'payment_intent', p2.payment_intent
          )
        )
        FROM payments p2 
        WHERE p2.reservation_id = r.reservation_id AND (p2.status = 'succeeded' OR p2.status = 'pending')
      ) as payments,
      -- Aggregate invoices
      (
        SELECT JSON_ARRAYAGG(
          JSON_OBJECT(
            'invoice_id', inv.id,
            'reservation_id', inv.reservation_id,
            'status', inv.status,
            'amount_due', inv.amount_due,
            'amount_paid', inv.amount_paid,
            'created', inv.created,
            'draft', inv.draft,
            'attempted', inv.attempted,
            'due_date', inv.due_date,
            'closed', inv.closed
          )
        )
        FROM invoices inv 
        WHERE inv.reservation_id = r.reservation_id
      ) as invoices
    FROM apartment_attributes AS aa 
    INNER JOIN reservations AS r ON aa.internal_name = r.property_id 
    INNER JOIN perm_res AS pr ON r.reservation_id = pr.reservation_id 
    ${whereClause}
    ORDER BY r.date_from ASC;
    `;
    // LIMIT ${limit} OFFSET ${offset};

    const data = await this.dataSource.query(query);

    const results = data.map((item) => {
      const paymentSchedule: Record<
        string,
        {
          due: number;
          paid: number;
          owed: number;
        }
      > = item?.payment_schedule ? JSON.parse(item.payment_schedule) : {};

      let due_date = Object.keys(paymentSchedule).find(
        (date) => paymentSchedule[date].paid < paymentSchedule[date].due,
      );

      if (!due_date) {
        const nextAddon = item?.addons?.find((a) => a.owed !== 0);
        due_date = nextAddon?.due_date ?? null;
      }

      if (filters.owedOnly || !due_date) {
        const lastPaymentScheduleDate = Object.keys(paymentSchedule).reduce(
          (latest, date) => (date > latest ? date : latest),
          '',
        );

        const lastAddonDate = item?.addons?.reduce(
          (latest, addon) =>
            addon.charged > addon.owed && addon.due_date > latest
              ? addon.due_date
              : latest,
          '',
        );

        due_date = [item.date_to, lastPaymentScheduleDate, lastAddonDate]
          .filter((date) => !!date)
          .reduce((latest, date) => (date > latest ? date : latest), '');
      }

      if (item.reservation_status === 'cancelled') {
        due_date = item.cancelled_on ?? null;
      }

      const totals = item?.payments
        ?.filter((p) => p.status === 'succeeded')
        ?.reduce(
          (acc, p) => {
            acc.net_amount += p.net_amount || 0;
            acc.amount += p.amount || 0;
            acc.refunds += p.amount_refunded || 0;
            return acc;
          },
          { net_amount: 0, amount: 0, refunds: 0 },
        );

      const sum_of_pending = item?.payments
        ?.filter((i) => i.status === 'pending')
        ?.reduce((sum, a) => sum + a.amount, 0);

      const netAmountTotal = totals?.net_amount?.toFixed(2);
      const amountTotal = totals?.amount?.toFixed(2);
      const refundsTotal = totals?.refunds?.toFixed(2);

      const sum_of_addons = item?.addons?.reduce(
        (sum, a) => sum + a.charged,
        0,
      );
      const sumScheduleOwed =
        Object.values(paymentSchedule).reduce(
          (sum, e): any => sum + e.owed,
          0,
        ) || item.chargeable_price - item.already_paid;

      const sumCancellationFee =
        item.reservation_status === 'cancelled'
          ? item.cancellation_fee - item.already_paid
          : 0;

      const sumAddonsOwed = item?.addons?.reduce((sum, a) => sum + a.owed, 0);

      if (
        sumScheduleOwed + sumCancellationFee + (sumAddonsOwed ?? 0) < 0 &&
        item.reservation_status !== 'cancelled' &&
        item.cancellation_fee_refund_approval === 1
      ) {
        due_date = item.date_from ?? null;
      }

      return {
        ...item,
        payment_schedule: paymentSchedule,
        due_date,
        sum_of_payments: netAmountTotal,
        sum_of_refunds: refundsTotal,
        sum_of_payments_amount: amountTotal,
        sum_of_addons: sum_of_addons,
        amount_owed:
          item.reservation_status === 'cancelled'
            ? sumCancellationFee
            : item.chargeable_price - item.already_paid,
        addons_owed: sumAddonsOwed ?? 0,
        notes: item?.notes ? item.notes.trim().split(/<[^>]+>/g) : [],
        sum_of_pending,
      };
    });

    return {
      data: results,
      // total,
      // page,
      // limit,
      // totalPages: Math.ceil(total / limit),
    };
  }

  async suggestReservationsByPayment(paymentId: string): Promise<any[]> {
    // Fetch the payment data
    const paymentQuery = `
    SELECT *
    FROM payments
    WHERE payment_id = '${paymentId}';
  `;

    const paymentData = await this.dataSource.query(paymentQuery);

    if (paymentData.length === 0) {
      return [];
    }

    const payment = paymentData[0];

    // Extract relevant payment details
    const paymentAmount = payment.amount;
    const paymentDate = payment.date_created_payments;
    const paymentEmail = payment.email; // Email from payment data

    const distinctIdsQuery = `SELECT email, GROUP_CONCAT(DISTINCT user_id) AS user_ids
FROM reservations Where email = '${paymentEmail}'
GROUP BY email;`;

    const distinctIds = await this.dataSource.query(distinctIdsQuery);

    const user_ids = distinctIds[0]?.user_ids?.split(',') || [];

    let reservationQuery;

    if (user_ids?.length > 0) {
      reservationQuery = `
      SELECT r.reservation_id, r.date_from, r.date_to, r.chargeable_price, r.already_paid, r.reservation_status, r.email, r.multiunit_id, r.payment_schedule, r.name, r.sur_name,
      COALESCE((SELECT SUM(p.net_amount) 
                FROM payments p 
                WHERE p.reservation_id = r.reservation_id AND p.status = 'succeeded'), 0) as total_payments,
      COALESCE((SELECT SUM(a.owed)
                FROM reservations_addons a
                WHERE a.reservation_id = r.reservation_id), 0) AS addons_owed
      FROM reservations r
      WHERE r.user_id IN (${user_ids.map((id) => `'${id}'`).join(', ')}) 
      AND (r.reservation_status = 'active' OR r.reservation_status = 'cancelled');
    `;
    } else {
      reservationQuery = `
      SELECT r.reservation_id, r.date_from, r.date_to, r.chargeable_price, r.already_paid, r.reservation_status, r.email, r.multiunit_id, r.payment_schedule, r.name, r.sur_name,
      COALESCE((SELECT SUM(p.net_amount) 
                FROM payments p 
                WHERE p.reservation_id = r.reservation_id AND p.status = 'succeeded'), 0) as total_payments,
      COALESCE((SELECT SUM(a.owed)
                FROM reservations_addons a
                WHERE a.reservation_id = r.reservation_id), 0) AS addons_owed
      FROM reservations r
      WHERE r.email = '${paymentEmail}' 
      AND (r.reservation_status = 'active' OR r.reservation_status = 'cancelled');
    `;
    }

    const reservations = await this.dataSource.query(reservationQuery);

    // Calculate scores for each reservation
    const scoredReservations = reservations.map((reservation) => {
      let score = 0;

      // Compare reservation chargeable price with payment amount
      if (reservation.chargeable_price === paymentAmount) {
        score += 100;
      } else if (reservation.chargeable_price > paymentAmount) {
        score += 50;
      }

      // Check if the reservation is closest to the payment date
      const reservationDate = reservation.date_from;
      const dateDiff = Math.abs(
        new Date(paymentDate).getTime() - new Date(reservationDate).getTime(),
      );
      if (dateDiff <= 7 * 24 * 60 * 60 * 1000) {
        score += 30; // If the reservation is within a week of the payment date
      }

      // Check if payment is close to any scheduled payment
      const paymentSchedule = reservation.payment_schedule
        ? JSON.parse(reservation.payment_schedule)
        : {};
      const dueDates = Object.keys(paymentSchedule);
      const closestPaymentDate = dueDates.find(
        (date) => paymentSchedule[date].paid < paymentSchedule[date].due,
      );
      if (closestPaymentDate) {
        score += 20; // If there is a due payment date close
      }

      return { ...reservation, score };
    });

    // Sort reservations by score in descending order
    const sortedReservations = scoredReservations.sort(
      (a, b) => b.score - a.score,
    );

    // Return top suggestions
    return sortedReservations;
  }

  async suggestReservationsByCharge(
    amount,
    date_created_payments,
    email,
  ): Promise<any[]> {
    // Extract relevant payment details
    const paymentAmount = amount;
    const paymentDate = date_created_payments;
    const paymentEmail = email; // Email from payment data

    const distinctIdsQuery = `SELECT email, GROUP_CONCAT(DISTINCT user_id) AS user_ids
FROM reservations Where email = '${paymentEmail}'
GROUP BY email;`;

    const distinctIds = await this.dataSource.query(distinctIdsQuery);

    const user_ids = distinctIds[0]?.user_ids?.split(',') || [];

    let reservationQuery;

    if (user_ids?.length > 0) {
      reservationQuery = `
      SELECT r.reservation_id, r.date_from, r.date_to, r.chargeable_price, r.already_paid, r.reservation_status, r.email, r.multiunit_id, r.payment_schedule, r.name, r.sur_name,
      COALESCE((SELECT SUM(p.net_amount) 
                FROM payments p 
                WHERE p.reservation_id = r.reservation_id AND p.status = 'succeeded'), 0) as total_payments,
      COALESCE((SELECT SUM(a.owed)
                FROM reservations_addons a
                WHERE a.reservation_id = r.reservation_id), 0) AS addons_owed
      FROM reservations r
      WHERE r.user_id IN (${user_ids.map((id) => `'${id}'`).join(', ')}) 
      AND (r.reservation_status = 'active' OR r.reservation_status = 'cancelled');
    `;
    } else {
      reservationQuery = `
      SELECT r.reservation_id, r.date_from, r.date_to, r.chargeable_price, r.already_paid, r.reservation_status, r.email, r.multiunit_id, r.payment_schedule, r.name, r.sur_name,
      COALESCE((SELECT SUM(p.net_amount) 
                FROM payments p 
                WHERE p.reservation_id = r.reservation_id AND p.status = 'succeeded'), 0) as total_payments,
      COALESCE((SELECT SUM(a.owed)
                FROM reservations_addons a
                WHERE a.reservation_id = r.reservation_id), 0) AS addons_owed
      FROM reservations r
      WHERE r.email = '${paymentEmail}' 
      AND (r.reservation_status = 'active' OR r.reservation_status = 'cancelled');
    `;
    }

    const reservations = await this.dataSource.query(reservationQuery);

    // Calculate scores for each reservation
    const scoredReservations = reservations.map((reservation) => {
      let score = 0;

      // Compare reservation chargeable price with payment amount
      if (reservation.chargeable_price === paymentAmount) {
        score += 100;
      } else if (reservation.chargeable_price > paymentAmount) {
        score += 50;
      }

      // Check if the reservation is closest to the payment date
      const reservationDate = reservation.date_from;
      const dateDiff = Math.abs(
        new Date(paymentDate).getTime() - new Date(reservationDate).getTime(),
      );
      if (dateDiff <= 7 * 24 * 60 * 60 * 1000) {
        score += 30; // If the reservation is within a week of the payment date
      }

      // Check if payment is close to any scheduled payment
      const paymentSchedule = reservation.payment_schedule
        ? JSON.parse(reservation.payment_schedule)
        : {};
      const dueDates = Object.keys(paymentSchedule);
      const closestPaymentDate = dueDates.find(
        (date) => paymentSchedule[date].paid < paymentSchedule[date].due,
      );
      if (closestPaymentDate) {
        score += 20; // If there is a due payment date close
      }

      return { ...reservation, score };
    });

    // Sort reservations by score in descending order
    const sortedReservations = scoredReservations.sort(
      (a, b) => b.score - a.score,
    );

    // Return top suggestions
    return sortedReservations;
  }

  async reservationsAndSuggestReservationsByPayment(
    params: SuggestReservationDto,
  ): Promise<{
    all: any[];
    suggestions: any[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const { paymentId, page = 1, limit = 10, search = '' } = params;

    const suggestions =
      page > 1 || search.length
        ? []
        : await this.suggestReservationsByPayment(paymentId);

    const offset = (page - 1) * limit;
    const whereClauses: string[] = [];
    const queryParams: any[] = [];

    // Base condition - always include active or cancelled reservations
    whereClauses.push('(r.reservation_status = ? OR r.reservation_status = ?)');
    queryParams.push('active', 'cancelled');

    // Add search filter if provided
    if (search && search.trim()) {
      whereClauses.push(
        '(LOWER(r.name) LIKE LOWER(?) OR LOWER(r.sur_name) LIKE LOWER(?) OR LOWER(r.reservation_id) LIKE LOWER(?))',
      );
      const searchPattern = '%' + search.trim() + '%';
      queryParams.push(searchPattern, searchPattern, searchPattern);
    }

    // Base queries
    const baseSelect = `
    SELECT 
      r.reservation_id, 
      r.date_from, 
      r.date_to, 
      r.chargeable_price, 
      r.already_paid, 
      r.reservation_status, 
      r.email, 
      r.multiunit_id, 
      r.payment_schedule,
      r.name,
      r.sur_name,
      COALESCE((SELECT SUM(a.owed)
                FROM reservations_addons a
                WHERE a.reservation_id = r.reservation_id), 0) AS addons_owed
    FROM reservations r`;

    const baseCount = `
    SELECT COUNT(r.reservation_id) as total
    FROM reservations r`;

    // Build final queries
    let reservationsQuery = baseSelect;
    let countQuery = baseCount;

    if (whereClauses.length > 0) {
      const whereClause = ' WHERE ' + whereClauses.join(' AND ');
      reservationsQuery = reservationsQuery + whereClause;
      countQuery = countQuery + whereClause;
    }

    reservationsQuery =
      reservationsQuery + ' ORDER BY r.reservation_id DESC LIMIT ? OFFSET ?';

    try {
      // Execute both queries in parallel
      const [reservations, totalResult] = await Promise.all([
        this.dataSource.query(reservationsQuery, [
          ...queryParams,
          parseInt(limit.toString()),
          parseInt(offset.toString()),
        ]),
        this.dataSource.query(countQuery, queryParams),
      ]);

      const total = parseInt(totalResult[0].total);
      const totalPages = Math.ceil(total / limit);

      return {
        all: reservations,
        suggestions,
        total,
        page,
        limit,
        totalPages,
      };
    } catch (error) {
      console.error('Error fetching reservations:', error);
      throw new Error('Failed to fetch reservations');
    }
  }

  async getPayments(params: FindPaymentsDto): Promise<any> {
    const {
      search = null,
      status,
      reservationIdAvailable,
      hasReview,
      reviewOpen,
      disputeStatus,
      page = 1,
      limit = 10,
      dateFrom,
      dateTo,
    } = params;
    const offset = (page - 1) * limit;
    const whereClauses: string[] = [];
    const queryParams: any[] = [];

    // Add search filter if provided
    if (search) {
      const searchPattern = '%' + search + '%';

      whereClauses.push(`(
      LOWER(p.email) LIKE LOWER(?) OR 
      LOWER(p.payment_id) LIKE LOWER(?) OR 
      LOWER(p.reservation_id) LIKE LOWER(?) OR 
      (r.name IS NOT NULL AND LOWER(r.name) LIKE LOWER(?)) OR 
      (r.sur_name IS NOT NULL AND LOWER(r.sur_name) LIKE LOWER(?)) OR
      CAST(p.amount AS CHAR) LIKE ? OR
      CAST(p.net_amount AS CHAR) LIKE ? OR
      CAST(p.amount_refunded AS CHAR) LIKE ?
    )`);

      queryParams.push(
        searchPattern,
        searchPattern,
        searchPattern,
        searchPattern,
        searchPattern,
        searchPattern,
        searchPattern,
        searchPattern,
      );
    }

    if (status) {
      whereClauses.push('p.status = ?');
      queryParams.push(status);
    }

    if (dateFrom) {
      whereClauses.push('DATE(p.date_created_payments) >= DATE(?)');
      queryParams.push(this.formatDate(new Date(dateFrom)));
    }

    if (dateTo) {
      whereClauses.push('DATE(p.date_created_payments) <= DATE(?)');
      queryParams.push(this.formatDate(new Date(dateTo)));
    }

    if (reservationIdAvailable) {
      const condition =
        reservationIdAvailable === 'true' ? 'IS NOT NULL' : 'IS NULL';
      whereClauses.push('p.reservation_id ' + condition);
    }

    if (hasReview) {
      const condition = hasReview === 'true' ? 'IS NOT NULL' : 'IS NULL';
      whereClauses.push('p.review_id ' + condition);
    }

    if (reviewOpen) {
      const condition = reviewOpen === 'true' ? '= 1' : '= 0';
      whereClauses.push('p.open ' + condition);
    }

    if (disputeStatus) {
      whereClauses.push('p.dispute_status = ?');
      queryParams.push(disputeStatus);
    }

    // Base queries
    const baseSelect = `
    SELECT p.*, r.name, r.sur_name, r.phone
    FROM payments p
    LEFT JOIN reservations r ON p.reservation_id = r.reservation_id`;

    const baseCount = `
    SELECT COUNT(p.payment_id) as total, p.reservation_id,r.name, r.sur_name
    FROM payments p
    LEFT JOIN reservations r ON p.reservation_id = r.reservation_id`;

    // Build final queries
    let paymentsQuery = baseSelect;
    let countQuery = baseCount;

    if (whereClauses.length > 0) {
      const whereClause = ' WHERE ' + whereClauses.join(' AND ');
      paymentsQuery = paymentsQuery + whereClause;
      countQuery = countQuery + whereClause;
    }

    paymentsQuery =
      paymentsQuery + ' ORDER BY p.date_created_payments DESC LIMIT ? OFFSET ?';

    // Execute both queries in parallel
    const [payments, totalResult] = await Promise.all([
      this.dataSource.query(paymentsQuery, [
        ...queryParams,
        parseInt(limit.toString()),
        parseInt(offset.toString()),
      ]),
      this.dataSource.query(countQuery, queryParams),
    ]);

    const total = parseInt(totalResult[0].total);
    const totalPages = Math.ceil(total / limit);

    return {
      data: payments,
      total,
      page,
      limit,
      totalPages,
    };
  }

  /**
   * @deprecated This method is deprecated. Use RentalsUnitedAlreadyPaidService.updateAlreadyPaidThroughRU() instead.
   * Direct database updates to already_paid should be avoided - always go through Rentals United API first.
   */
  async updateReservationPaidAmount(
    reservationId: string,
    amount: number,
  ): Promise<{
    success: boolean;
    message: string;
    reservationId: string;
    previouslyPaid: number;
    newPaidAmount: number;
  }> {
    // Get current already_paid amount
    const getCurrentQuery = `
    SELECT already_paid
    FROM reservations
    WHERE reservation_id = ?
  `;

    const currentData = await this.dataSource.query(getCurrentQuery, [
      reservationId,
    ]);

    if (currentData.length === 0) {
      throw new Error(`Reservation with ID ${reservationId} not found`);
    }

    const previouslyPaid = currentData[0].already_paid || 0;

    // Update with the new amount
    const updateQuery = `
    UPDATE reservations
    SET already_paid = ?
    WHERE reservation_id = ?
  `;

    await this.dataSource.query(updateQuery, [amount, reservationId]);
    await this.logReservationModification(
      reservationId,
      'already_paid_update',
      {
        old_already_paid: previouslyPaid,
        new_already_paid: amount,
        from: 'payments-due-page',
      },
    );

    return {
      success: true,
      message: `Successfully updated already_paid amount for reservation ${reservationId}`,
      reservationId: reservationId,
      previouslyPaid: previouslyPaid,
      newPaidAmount: amount,
    };
  }

  async updateReservationIdForPayment(
    paymentId: string,
    reservationId: string | null,
  ): Promise<{
    success: boolean;
    message: string;
  }> {
    // First, check if the reservation exists
    const reservationCheckQuery = `
      SELECT reservation_id, already_paid, chargeable_price
      FROM reservations
      WHERE reservation_id = ?
    `;

    const reservationData = await this.dataSource.query(reservationCheckQuery, [
      reservationId,
    ]);

    if (
      reservationData.length === 0 &&
      reservationId !== null &&
      reservationId !== 'NONE'
    ) {
      throw new Error(`Reservation with ID ${reservationId} not found`);
    }

    // Update the already_paid field with the calculated sum
    const updateQuery = `
      UPDATE payments
      SET reservation_id = ?
      WHERE payment_id = ?
    `;

    await this.dataSource.query(updateQuery, [reservationId, paymentId]);

    return {
      success: true,
      message: `Successfully updated already_paid amount for reservation ${reservationId}`,
    };
  }

  async createInvoiceForPayment(createInvoiceDto: CreateInvoiceDto): Promise<{
    success: boolean;
    message: string;
    invoice: Stripe.Invoice;
  }> {
    try {
      const { customer, invoice, line_items } = createInvoiceDto;

      // Option 1: Using Price-based approach (Most Flexible)
      // First create prices for each item if needed, then use those prices

      // Option 2: Using unit_amount and quantity (Recommended for simple cases)
      // Create the invoice in draft status first
      const invoiceParams: Stripe.InvoiceCreateParams = {
        customer: customer.customer_id,
        collection_method: 'send_invoice',
        auto_advance: false,
        description: invoice.description,
        metadata: {
          reservation_id: invoice.reservation_id,
          notes: invoice.notes,
          description: invoice.description,
          due_date: invoice.due_date,
        },
        days_until_due: 3,
      };

      const createdInvoice = await this.stripe.invoices.create(invoiceParams);

      // Add line items using unit_amount and quantity (this is the correct approach)
      const lineItemsData = line_items.map((item) => ({
        price_data: {
          currency: invoice.currency || 'usd',
          unit_amount: this.dollarsToCents(item.price),
          product_data: {
            name: item.description,
          },
        },
      }));

      await this.stripe.invoices.addLines(createdInvoice.id, {
        lines: lineItemsData,
      });

      this.logger.log(
        `Invoice created in draft status: ${createdInvoice.id} for customer: ${customer.customer_id}`,
      );

      return {
        success: true,
        message: `Successfully created invoice with ID: ${createdInvoice.id}`,
        invoice: createdInvoice,
      };
    } catch (error) {
      this.logger.error('Failed to create invoice:', error.message);
      return {
        success: false,
        message: `Failed to create invoice: ${error.message}`,
        invoice: null,
      };
    }
  }

  async createCustomer(customerData: {
    id?: string;
    email: string;
    name?: string;
    metadata?: Record<string, string>;
  }): Promise<Stripe.Customer> {
    const params: Stripe.CustomerCreateParams = {
      email: customerData.email,
      name: customerData.name,
      metadata: customerData.metadata || {},
    };

    return await this.stripe.customers.create(params);
  }

  async getReservationIdFromOrderId(orderId: string): Promise<{
    success: boolean;
    message: string;
    reservationId?: string;
  }> {
    // First, check if the order exists
    const orderCheckQuery = `
    SELECT reservation_id
    FROM perm_res
    WHERE hyatus_order_id = ?
  `;

    const orderData = await this.dataSource.query(orderCheckQuery, [orderId]);

    if (orderData.length === 0) {
      return {
        success: false,
        message: `Order with ID ${orderId} not found`,
      };
    }

    const reservationId = orderData[0].reservation_id;

    return {
      success: true,
      message: `Successfully retrieved reservation ID for order ${orderId}`,
      reservationId,
    };
  }

  async insertOrUpdatePayment(
    id: string,
    customer: string,
    reservationId: string,
    status: string,
    formattedAmount: number,
    formattedAmountRefunded: number,
    email: string,
    dateCreatedPayments: Date,
    description: string,
    userId: string,
    payment_intent: string,
    currency: string,
  ): Promise<{
    success: boolean;
    message: string;
  }> {
    try {
      // Insert or update operation using raw SQL query
      const query = `
      INSERT INTO payments (
        payment_id,
        customer_id,
        reservation_id,
        status,
        amount,
        amount_refunded,
        processor,
        email,
        date_created_payments,
        description,
        user_id,
        payment_intent,
        currency
      ) 
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        customer_id = VALUES(customer_id),
        reservation_id = VALUES(reservation_id),
        status = VALUES(status),
        amount = VALUES(amount),
        amount_refunded = VALUES(amount_refunded),
        processor = VALUES(processor),
        email = VALUES(email),
        date_created_payments = VALUES(date_created_payments),
        description = VALUES(description),
        user_id = VALUES(user_id),
        payment_intent = VALUES(payment_intent),
        currency = VALUES(currency);
    `;

      await this.dataSource.query(query, [
        id,
        customer,
        reservationId,
        status,
        formattedAmount,
        formattedAmountRefunded,
        'Stripe', // processor
        email,
        dateCreatedPayments,
        description,
        userId,
        payment_intent,
        currency,
      ]);

      return {
        success: true,
        message: `Payment with ID ${id} successfully inserted/updated.`,
      };
    } catch (error) {
      throw error;
    }
  }

  async getUserIDsByEmail(email: string): Promise<string[]> {
    const query = `
      SELECT DISTINCT user_id FROM reservations WHERE email = ?
    `;

    const result = await this.dataSource.query(query, [email]);
    return result.map((row: any) => row.user_id);
  }

  async getChargeRefundSummary(chargeId: string): Promise<{
    success: boolean;
    message: string;
    charge?: Stripe.Charge;
    charge_summary?: {
      charge_id: string;
      amount: number;
      currency: string;
      amount_refunded: number;
      description?: string | null;
      metadata?: Record<string, string>;
      payment_intent_id?: string;
      invoice_id?: string;
      created: number;
      balance_transaction: any;
    };
    refunds?: Array<{
      refund_id: string;
      amount: number;
      currency: string;
      reason?: Stripe.Refund.Reason | null;
      description?: string | null;
      metadata?: Record<string, string>;
      status: any;
      balance_transaction_id?: string | null;
      created: number;
    }>;
    totals?: {
      refunds_count: number;
      total_refunded: number;
    };
    notFound?: boolean;
  }> {
    try {
      // Get the charge to read top level data and also to validate the id
      const charge = (await this.stripe.charges.retrieve(chargeId, {
        expand: ['invoice', 'payment_intent', 'balance_transaction'],
      })) as Stripe.Charge & { invoice?: string | Stripe.Invoice };

      // List all refunds for this charge to avoid pagination surprises
      const refundsList = await this.stripe.refunds.list({
        charge: chargeId,
        limit: 100,
        expand: ['data.balance_transaction'],
      });

      const [chargePayment] = await this.dataSource.query(
        `
      SELECT reservation_id, date_created_payments, description FROM payments WHERE payment_id = ? LIMIT 1`,
        [chargeId],
      );

      const reservationId = chargePayment?.reservation_id;

      let orderIdDetails: any = {};

      const { orders } = this.extractOrderAndReservationIds(
        chargePayment?.description ?? charge?.description,
      );

      if (orders?.[0]) {
        orderIdDetails = await this.fetchHyatusOrder(
          orders?.[0],
          chargePayment?.date_created_payments,
        );
      }
      if (reservationId) {
        const [details] = await this.dataSource.query(
          `SELECT date_to, date_from FROM reservations WHERE reservation_id = ? LIMIT 1`,
          [reservationId],
        );
        orderIdDetails = {
          ...orderIdDetails,
          date_to: details?.date_to,
          date_from: details?.date_from,
        };
      }

      const refunds = (refundsList.data || []).map((r) => ({
        refund_id: r.id,
        amount: r.amount,
        currency: r.currency,
        reason: r.reason ?? null,
        description: r.description ?? null,
        metadata: r.metadata || {},
        status: r.status,
        balance_transaction_id:
          typeof r.balance_transaction === 'string'
            ? r.balance_transaction
            : (r.balance_transaction?.id ?? null),
        created: r.created,
      }));

      const totalRefunded = refunds.reduce((sum, r) => sum + r.amount, 0);

      const charge_summary = {
        charge_id: charge.id,
        amount: charge.amount,
        currency: charge.currency,
        amount_refunded: charge.amount_refunded ?? 0,
        description: charge.description ?? null,
        metadata: (charge.metadata ?? {}) as Record<string, string>,
        payment_intent_id:
          typeof charge.payment_intent === 'string'
            ? charge.payment_intent
            : charge.payment_intent?.id,
        invoice_id:
          typeof charge.invoice === 'string'
            ? charge.invoice
            : charge.invoice?.id,
        created: charge.created,
        balance_transaction: charge.balance_transaction,
        orderIdDetails,
      };

      return {
        success: true,
        message: 'Refund details loaded',
        charge,
        charge_summary,
        refunds,
        totals: {
          refunds_count: refunds.length,
          total_refunded: totalRefunded,
        },
      };
    } catch (err: any) {
      // Stripe returns this shape for missing resources
      if (
        err?.type === 'StripeInvalidRequestError' &&
        err?.code === 'resource_missing'
      ) {
        this.logger.warn(`No such charge ${chargeId}`);
        return {
          success: false,
          message: `No such charge ${chargeId}`,
          notFound: true,
        };
      }

      this.logger.error(
        `getChargeRefundSummary error for ${chargeId}: ${err?.message}`,
      );
      return {
        success: false,
        message: `Failed to load refund details for ${chargeId}: ${err?.message}`,
      };
    }
  }

  async logReservationModification(
    reservation_id: string,
    log_type: string,
    data: any,
    comments?: string,
    user?,
  ) {
    try {
      await this.dataSource.query(
        `INSERT INTO logs (key_type, \`key\`, log_type, data, date) VALUES (?, ?, ?, ?, ?)`,
        [
          'reservation',
          reservation_id,
          log_type,
          JSON.stringify({ ...data, user, default_comments: comments }),
          new Date(),
        ],
      );
    } catch (error) {
      console.error('Failed to log reservation modification:', error);
    }
  }

  async getAddonServices() {
    try {
      const data = await this.dataSource.query(
        `Select idaddons, name, price_flat from addons;`,
      );
      return data;
    } catch (error) {
      console.error('Failed to log reservation modification:', error);
    }
  }

  async saveReservationAddon(body: SaveReservationAddonDto) {
    try {
      const { reservationId, service, cost, charge, dueDate, note } = body;

      const res = await this.dataSource.query(
        `INSERT INTO reservations_addons (
        reservation_id,
        service_id,
        cost,
        service_details,
        charged,
        due_date
      ) VALUES (?, ?, ?, ?, ?, ?)`,
        [reservationId, service, cost, note, charge, dueDate],
      );

      return {
        success: true,
        message: 'Addon saved successfully.',
        data: res,
      };
    } catch (error) {
      console.error('Failed to save reservation addon:', error);
      return {
        success: false,
        message: 'Failed to save addon.',
        error: error.message || 'Unknown error occurred',
      };
    }
  }

  async updateReservationAddon(body: UpdateReservationAddonDto) {
    try {
      const { id, service, cost, charge, dueDate, note } = body;

      const res = await this.dataSource.query(
        `UPDATE reservations_addons SET 
        service_id = ?,
        cost = ?,
        service_details = ?,
        charged = ?,
        due_date = ?
      WHERE id = ?`,
        [service, cost, note, charge, dueDate, id],
      );

      // Check if any rows were affected
      if (res.affectedRows === 0) {
        return {
          success: false,
          message: 'Reservation addon not found.',
          statusCode: 404,
        };
      }

      return {
        success: true,
        message: 'Addon updated successfully.',
        data: res,
      };
    } catch (error) {
      console.error('Failed to update reservation addon:', error);
      return {
        success: false,
        message: 'Failed to update addon.',
        error: error.message || 'Unknown error occurred',
        statusCode: 500,
      };
    }
  }

  async deleteReservationAddon(id: string) {
    try {
      const res = await this.dataSource.query(
        `DELETE FROM reservations_addons WHERE id = ?`,
        [id],
      );

      // Check if any rows were affected
      if (res.affectedRows === 0) {
        return {
          success: false,
          message: 'Reservation addon not found.',
          statusCode: 404,
        };
      }

      return {
        success: true,
        message: 'Addon deleted successfully.',
        data: res,
      };
    } catch (error) {
      console.error('Failed to delete reservation addon:', error);
      return {
        success: false,
        message: 'Failed to delete addon.',
        error: error.message || 'Unknown error occurred',
        statusCode: 500,
      };
    }
  }

  async splitPayment(body: SplitReservationDto) {
    const paymentId = body.paymentId;
    const splits = body.splits;

    const [payment] = await this.dataSource.query(
      `SELECT * FROM payments WHERE payment_id = ?`,
      [paymentId],
    );

    if (!payment) {
      throw new Error(`Payment with ID ${paymentId} not found`);
    }

    const paymentSplit = splits.map((split, index) => {
      return {
        payment_id: paymentId + '-' + index,
        parent_id: paymentId, // Set the original payment ID as parent
        amount: split?.amount,
        reservation_id: split?.reservationId,
        status: payment.status, // Inherit the same status as parent payment
        description: payment?.description ?? '-',
        // You might also want to inherit other fields from the parent payment
        customer_id: payment.customer_id,
        processor: payment.processor,
        email: payment.email,
        date_created_payments: payment.date_created_payments,
        user_id: payment.user_id,
        payment_intent: payment.payment_intent,
        amount_refunded: 0, // Initialize as 0 for new split payments
      };
    });

    try {
      // Insert all split payments into the database
      for (const splitPayment of paymentSplit) {
        const insertQuery = `
        INSERT INTO payments (
          payment_id,
          parent_id,
          customer_id,
          reservation_id,
          status,
          amount,
          amount_refunded,
          processor,
          email,
          date_created_payments,
          description,
          user_id,
          payment_intent
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;

        await this.dataSource.query(insertQuery, [
          splitPayment.payment_id,
          splitPayment.parent_id,
          splitPayment.customer_id,
          splitPayment.reservation_id,
          splitPayment.status,
          splitPayment.amount,
          splitPayment.amount_refunded,
          splitPayment.processor,
          splitPayment.email,
          splitPayment.date_created_payments,
          splitPayment.description,
          splitPayment.user_id,
          splitPayment.payment_intent,
        ]);
      }

      // Optionally, you might want to mark the original payment as split
      await this.dataSource.query(
        `UPDATE payments SET reservation_id = 'manual-split' WHERE payment_id = ?`,
        [paymentId],
      );

      // // Log the split operation
      // await this.logReservationModification(
      //   paymentId,
      //   'payment_split',
      //   {
      //     original_payment_id: paymentId,
      //     split_payments: paymentSplit.map(p => ({
      //       payment_id: p.payment_id,
      //       reservation_id: p.reservation_id,
      //       amount: p.amount
      //     })),
      //     total_splits: splits.length,
      //   },
      //   `Payment ${paymentId} was split into ${splits.length} parts`
      // );

      return {
        success: true,
        message: `Payment ${paymentId} successfully split into ${splits.length} parts`,
        original_payment_id: paymentId,
        split_payments: paymentSplit,
      };
    } catch (error) {
      this.logger.error(`Failed to split payment ${paymentId}:`, error);
      return {
        success: false,
        message: `Failed to split payment: ${error.message}`,
        error: error.message,
      };
    }
  }

  async getAddonsByReservation(reservationId: string) {
    try {
      const [reservation] = await this.dataSource.query(
        `SELECT * FROM reservations WHERE reservation_id = ?`,
        [reservationId],
      );

      if (!reservation) {
        throw new Error(`Reservation with ID ${reservationId} not found`);
      }
      // Optionally, you might want to mark the original payment as split
      const addons = await this.dataSource.query(
        `SELECT * 
        FROM reservations_addons ra 
        INNER JOIN addons a ON ra.service_id = a.idaddons
         WHERE reservation_id = ?`,
        [reservationId],
      );

      return addons;
    } catch (error) {
      return {
        success: false,
        message: `Failed to get addons for reservations: ${error.message}`,
        error: error.message,
      };
    }
  }

  async updateAddonIdForPayment(
    paymentId: string,
    addonId: string | null,
  ): Promise<{
    success: boolean;
    message: string;
  }> {
    // First, check if the reservation exists
    const addonsCheckQuery = `
      SELECT id, charged, owed
      FROM reservations_addons
      WHERE id = ?
    `;

    const addonData = await this.dataSource.query(addonsCheckQuery, [addonId]);

    if (addonData.length === 0 && addonId !== null) {
      throw new Error(`Addon with ID ${addonId} not found`);
    }

    // Update the already_paid field with the calculated sum
    const updateQuery = `
      UPDATE payments
      SET addon_id = ?
      WHERE payment_id = ?
    `;

    await this.dataSource.query(updateQuery, [addonId, paymentId]);

    return {
      success: true,
      message: `Successfully updated addonid for payment ${addonId}`,
    };
  }

  async getInvoices(params: FindPaymentsDto): Promise<any> {
    const {
      search = null,
      status,
      reservationIdAvailable,
      page = 1,
      limit = 10,
      dateFrom,
      dateTo,
    } = params;
    const offset = (page - 1) * limit;
    const whereClauses: string[] = [];
    const queryParams: any[] = [];

    // Add search filter if provided
    if (search) {
      const searchPattern = '%' + search + '%';

      whereClauses.push(`(
      LOWER(i.reservation_id) LIKE LOWER(?) OR 
      (r.name IS NOT NULL AND LOWER(r.name) LIKE LOWER(?)) OR 
      (r.sur_name IS NOT NULL AND LOWER(r.sur_name) LIKE LOWER(?)) OR
      )`);
      // CAST(i.amount_due AS CHAR) LIKE ? OR
      // CAST(i.amount_paid  AS CHAR) LIKE ?

      queryParams.push(
        searchPattern,
        searchPattern,
        searchPattern,
        searchPattern,
        searchPattern,
        searchPattern,
        searchPattern,
        searchPattern,
      );
    }

    if (status) {
      whereClauses.push('i.status = ?');
      queryParams.push(status);
    }

    if (dateFrom) {
      whereClauses.push('DATE(i.created) >= DATE(?)');
      queryParams.push(this.formatDate(new Date(dateFrom)));
    }

    if (dateTo) {
      whereClauses.push('DATE(i.created) <= DATE(?)');
      queryParams.push(this.formatDate(new Date(dateTo)));
    }

    if (reservationIdAvailable) {
      const condition =
        reservationIdAvailable === 'true' ? 'IS NOT NULL' : 'IS NULL';
      whereClauses.push('i.reservation_id ' + condition);
    }

    // Base queries
    const baseSelect = `
    SELECT i.id, i.reservation_id, i.status, i.created, i.due_date, r.name, r.sur_name, r.phone, i.status, i.amount_due, i.amount_paid, i.attempt_count, i.amount_remaining
    FROM invoices i
    LEFT JOIN reservations r ON i.reservation_id = r.reservation_id`;

    const baseCount = `
    SELECT COUNT(i.id) as total, i.reservation_id, r.name, r.sur_name
    FROM invoices i
    LEFT JOIN reservations r ON i.reservation_id = r.reservation_id`;

    // Build final queries
    let invoicesQuery = baseSelect;
    let countQuery = baseCount;

    if (whereClauses.length > 0) {
      const whereClause = ' WHERE ' + whereClauses.join(' AND ');
      invoicesQuery = invoicesQuery + whereClause;
      countQuery = countQuery + whereClause;
    }

    invoicesQuery = invoicesQuery + ' ORDER BY i.created DESC LIMIT ? OFFSET ?';

    // Execute both queries in parallel
    const [invoices, totalResult] = await Promise.all([
      this.dataSource.query(invoicesQuery, [
        ...queryParams,
        parseInt(limit.toString()),
        parseInt(offset.toString()),
      ]),
      this.dataSource.query(countQuery, queryParams),
    ]);

    const total = parseInt(totalResult[0].total);
    const totalPages = Math.ceil(total / limit);

    return {
      data: invoices,
      total,
      page,
      limit,
      totalPages,
    };
  }

  async getInvoiceLineItems(invoiceId: string) {
    const data = await this.stripe.invoiceItems.list({
      invoice: invoiceId,
      limit: 100,
    });

    const lineItems = data.data.map((item) => ({
      id: item.id,
      description: item.description,
      quantity: item.quantity,
      amount: item.amount,
      total: item.amount * item.quantity,
    }));
    return lineItems;
  }

  async finalizeInvoice(invoiceId: string) {
    await this.stripe.invoices.finalizeInvoice(invoiceId);
    return { success: true, message: 'Invoice finalized successfully' };
  }

  async voidInvoice(invoiceId: string): Promise<{
    success: boolean;
    message: string;
    invoice?: Stripe.Invoice;
  }> {
    try {
      const invoice = await this.stripe.invoices.voidInvoice(invoiceId);

      // Update the invoice status in the local database
      await this.dataSource.query(
        `UPDATE invoices SET status = 'void' WHERE id = ?`,
        [invoiceId],
      );

      this.logger.log(`Invoice ${invoiceId} voided successfully`);

      return {
        success: true,
        message: 'Invoice voided successfully',
        invoice,
      };
    } catch (error) {
      this.logger.error(`Failed to void invoice ${invoiceId}:`, error.message);
      return {
        success: false,
        message: `Failed to void invoice: ${error.message}`,
      };
    }
  }

  async updateInvoiceReservationId(
    invoiceId: string,
    reservationId: string | null,
  ): Promise<{
    success: boolean;
    message: string;
  }> {
    try {
      // Validate reservation exists if provided
      if (reservationId && reservationId !== 'NONE') {
        const reservationCheckQuery = `
          SELECT reservation_id
          FROM reservations
          WHERE reservation_id = ?
        `;
        const reservationData = await this.dataSource.query(
          reservationCheckQuery,
          [reservationId],
        );

        if (reservationData.length === 0) {
          return {
            success: false,
            message: `Reservation with ID ${reservationId} not found`,
          };
        }
      }

      // Update the invoice's reservation_id in the local database
      await this.dataSource.query(
        `UPDATE invoices SET reservation_id = ? WHERE id = ?`,
        [reservationId, invoiceId],
      );

      // Update Stripe invoice metadata with the reservation ID
      await this.stripe.invoices.update(invoiceId, {
        metadata: {
          reservation_id: reservationId || '',
        },
      });

      this.logger.log(
        `Invoice ${invoiceId} reservation ID updated to ${reservationId}`,
      );

      return {
        success: true,
        message: `Successfully updated reservation ID for invoice ${invoiceId}`,
      };
    } catch (error) {
      this.logger.error(
        `Failed to update reservation ID for invoice ${invoiceId}:`,
        error.message,
      );
      return {
        success: false,
        message: `Failed to update invoice reservation ID: ${error.message}`,
      };
    }
  }

  async suggestReservationsForInvoice(
    params: SuggestReservationForInvoiceDto,
  ): Promise<{
    all: any[];
    suggestions: any[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const { invoiceId, page = 1, limit = 10, search = '' } = params;

    const suggestions =
      page > 1 || search.length
        ? []
        : await this.suggestReservationsByInvoice(invoiceId);

    const offset = (page - 1) * limit;
    const whereClauses: string[] = [];
    const queryParams: any[] = [];

    // Base condition - always include active or cancelled reservations
    whereClauses.push('(r.reservation_status = ? OR r.reservation_status = ?)');
    queryParams.push('active', 'cancelled');

    // Add search filter if provided
    if (search && search.trim()) {
      whereClauses.push(
        '(LOWER(r.name) LIKE LOWER(?) OR LOWER(r.sur_name) LIKE LOWER(?) OR LOWER(r.reservation_id) LIKE LOWER(?))',
      );
      const searchPattern = '%' + search.trim() + '%';
      queryParams.push(searchPattern, searchPattern, searchPattern);
    }

    // Base queries
    const baseSelect = `
    SELECT 
      r.reservation_id, 
      r.date_from, 
      r.date_to, 
      r.chargeable_price, 
      r.already_paid, 
      r.reservation_status, 
      r.email, 
      r.multiunit_id, 
      r.payment_schedule,
      r.name,
      r.sur_name,
      COALESCE((SELECT SUM(a.owed)
                FROM reservations_addons a
                WHERE a.reservation_id = r.reservation_id), 0) AS addons_owed
    FROM reservations r`;

    const baseCount = `
    SELECT COUNT(r.reservation_id) as total
    FROM reservations r`;

    // Build final queries
    let reservationsQuery = baseSelect;
    let countQuery = baseCount;

    if (whereClauses.length > 0) {
      const whereClause = ' WHERE ' + whereClauses.join(' AND ');
      reservationsQuery = reservationsQuery + whereClause;
      countQuery = countQuery + whereClause;
    }

    reservationsQuery =
      reservationsQuery + ' ORDER BY r.reservation_id DESC LIMIT ? OFFSET ?';

    try {
      // Execute both queries in parallel
      const [reservations, totalResult] = await Promise.all([
        this.dataSource.query(reservationsQuery, [
          ...queryParams,
          parseInt(limit.toString()),
          parseInt(offset.toString()),
        ]),
        this.dataSource.query(countQuery, queryParams),
      ]);

      const total = parseInt(totalResult[0].total);
      const totalPages = Math.ceil(total / limit);

      return {
        all: reservations,
        suggestions,
        total,
        page,
        limit,
        totalPages,
      };
    } catch (error) {
      console.error('Error fetching reservations for invoice:', error);
      throw new Error('Failed to fetch reservations');
    }
  }

  async suggestReservationsByInvoice(invoiceId: string): Promise<any[]> {
    try {
      // Get invoice data from Stripe
      const stripeInvoice = await this.stripe.invoices.retrieve(invoiceId);

      const invoiceAmount = stripeInvoice.amount_due;
      const invoiceDate = new Date(stripeInvoice.created * 1000);
      const invoiceEmail = stripeInvoice.customer_email;
      const invoiceMetadata = stripeInvoice.metadata || {};
      const metadataReservationId = invoiceMetadata.reservation_id;

      // If reservation ID is in metadata, prioritize it
      if (metadataReservationId) {
        const [matchedReservation] = await this.dataSource.query(
          `SELECT r.reservation_id, r.date_from, r.date_to, r.chargeable_price, r.already_paid, r.reservation_status, r.email, r.multiunit_id, r.payment_schedule, r.name, r.sur_name
          FROM reservations r
          WHERE r.reservation_id = ?`,
          [metadataReservationId],
        );

        if (matchedReservation) {
          return [{ ...matchedReservation, score: 200 }];
        }
      }

      // Find user IDs by email
      let user_ids: string[] = [];
      if (invoiceEmail) {
        const distinctIdsQuery = `SELECT email, GROUP_CONCAT(DISTINCT user_id) AS user_ids
          FROM reservations WHERE email = ?
          GROUP BY email;`;

        const distinctIds = await this.dataSource.query(distinctIdsQuery, [
          invoiceEmail,
        ]);
        user_ids = distinctIds[0]?.user_ids?.split(',') || [];
      }

      let reservationQuery;

      if (user_ids.length > 0) {
        reservationQuery = `
        SELECT r.reservation_id, r.date_from, r.date_to, r.chargeable_price, r.already_paid, r.reservation_status, r.email, r.multiunit_id, r.payment_schedule, r.name, r.sur_name,
        COALESCE((SELECT SUM(p.net_amount) 
                  FROM payments p 
                  WHERE p.reservation_id = r.reservation_id AND p.status = 'succeeded'), 0) as total_payments,
        COALESCE((SELECT SUM(a.owed)
                  FROM reservations_addons a
                  WHERE a.reservation_id = r.reservation_id), 0) AS addons_owed
        FROM reservations r
        WHERE r.user_id IN (${user_ids.map((id) => `'${id}'`).join(', ')}) 
        AND (r.reservation_status = 'active' OR r.reservation_status = 'cancelled');
      `;
      } else if (invoiceEmail) {
        reservationQuery = `
        SELECT r.reservation_id, r.date_from, r.date_to, r.chargeable_price, r.already_paid, r.reservation_status, r.email, r.multiunit_id, r.payment_schedule, r.name, r.sur_name,
        COALESCE((SELECT SUM(p.net_amount) 
                  FROM payments p 
                  WHERE p.reservation_id = r.reservation_id AND p.status = 'succeeded'), 0) as total_payments,
        COALESCE((SELECT SUM(a.owed)
                  FROM reservations_addons a
                  WHERE a.reservation_id = r.reservation_id), 0) AS addons_owed
        FROM reservations r
        WHERE r.email = '${invoiceEmail}' 
        AND (r.reservation_status = 'active' OR r.reservation_status = 'cancelled');
      `;
      } else {
        // No email available, return empty suggestions
        return [];
      }

      const reservations = await this.dataSource.query(reservationQuery);

      // Calculate scores for each reservation
      const scoredReservations = reservations.map((reservation) => {
        let score = 0;

        // Compare reservation chargeable price with invoice amount (convert cents to dollars)
        const invoiceAmountDollars = this.centsToDollars(invoiceAmount);
        if (reservation.chargeable_price === invoiceAmountDollars) {
          score += 100;
        } else if (reservation.chargeable_price > invoiceAmountDollars) {
          score += 50;
        }

        // Check if the reservation is closest to the invoice date
        const reservationDate = new Date(reservation.date_from);
        const dateDiff = Math.abs(
          invoiceDate.getTime() - reservationDate.getTime(),
        );
        if (dateDiff <= 7 * 24 * 60 * 60 * 1000) {
          score += 30; // If the reservation is within a week of the invoice date
        }

        // Check if invoice due date is close to any scheduled payment
        const paymentSchedule = reservation.payment_schedule
          ? JSON.parse(reservation.payment_schedule)
          : {};
        const dueDates = Object.keys(paymentSchedule);
        const closestPaymentDate = dueDates.find(
          (date) => paymentSchedule[date].paid < paymentSchedule[date].due,
        );
        if (closestPaymentDate) {
          score += 20; // If there is a due payment date close
        }

        return { ...reservation, score };
      });

      // Sort reservations by score in descending order
      const sortedReservations = scoredReservations.sort(
        (a, b) => b.score - a.score,
      );

      return sortedReservations;
    } catch (error) {
      this.logger.error(
        `Error suggesting reservations for invoice ${invoiceId}:`,
        error.message,
      );
      return [];
    }
  }

  async sendReminderInvoice(
    invoiceId: string,
    reservationId: string,
    templateId: number = 72,
  ) {
    try {
      // Query to get message template
      const query = `
          SELECT message, subject FROM message_template
          WHERE message_template.template_name = ?
        `;

      const results = await this.dataSource.query(query, [
        'Invoice Past Due Reminder',
      ]);

      const invoice = await this.stripe.invoices.retrieve(invoiceId);

      const invoice_link = invoice?.hosted_invoice_url;

      if (results.length === 1) {
        const result = results[0];
        const subject = result.subject;

        const [guestInfo] = await this.dataSource.query(
          `SELECT name, email, phone, reservation_id FROM reservations WHERE reservation_id = ? LIMIT 1`,
          [reservationId],
        );

        // Prepare payload for API call
        const payload = {
          comment: result.message,
          ticket_subject: subject,
          publicity: true,
          reservation: {
            ...guestInfo,
            invoice_link: invoice_link,
            invoice_due_date: new Date(invoice.due_date * 1000)?.toDateString(),
          },
          email_override: false,
          ticket_status: 'solved',
        };
        // // Make HTTP POST request to the API endpoint
        const apiUrl =
          'https://fqpf4b97ni.execute-api.us-east-1.amazonaws.com/dev/zendesk/create-zendesk-ticket-on-behalf';

        const headers = {
          'x-api-key': process.env.AWS_ZENDESK_TICKET_CREATE_TOKEN,
          'Content-Type': 'application/json',
        };

        const response = await firstValueFrom(
          this.httpService.post(apiUrl, payload, { headers }),
        );

        return response.data;
      } else {
        throw new Error(`Template with ID ${templateId} not found`);
      }
    } catch (error) {
      console.error('Error sending template email:', error.data);
      throw error;
    }
  }

  async fetchHyatusOrder(orderId: string | number, date: Date) {
    const now = date ?? new Date();
    const to = new Date();
    to.setDate(now.getDate() + 10);
    now.setDate(now.getDate() - 10);

    const url = `https://www.hyatus.com/wp-admin/admin-ajax.php?action=hyatus_get_orders&token=hyatus-get-orders&hyatus-get-orders&date_from=${this.formatDate(now)}&date_to=${this.formatDate(to)}`;
    console.log(url);
    const res = await fetch(url);
    const data = await res.json();
    const orders = data?.data ?? [];
    return orders.find((o: any) => String(o.order_id) === String(orderId));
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
}
