import {
  forwardRef,
  HttpException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { UsersService } from 'src/users/users.service';
import { DataSource } from 'typeorm';
import Stripe from 'stripe';
import { keys } from 'src/configs/keys';
import { HttpService } from '@nestjs/axios';

@Injectable()
export class BanlistService {
  private readonly logger = new Logger(BanlistService.name);
  private readonly stripe = new Stripe(keys.stripeSecretKey);

  private readonly emailListAlias = 'email_blocklist';
  private readonly fingerprintListAlias = 'card_fingerprint_blocklist';
  private readonly customerIdListAlias = 'customer_id_blocklist';
  private emailListId = '';
  private fingerprintListId = '';
  private customerIdListId = '';

  constructor(
    @Inject(forwardRef(() => UsersService))
    private userService: UsersService,
    @InjectDataSource() private dataSource: DataSource,
    private readonly httpService: HttpService,
  ) {}

  async getStripeAssociationsByEmail(
    email?: string,
    user_id?: string,
    ban = false,
    unban = false,
  ) {
    if (ban && unban) {
      throw new HttpException('Cannot ban and unban at the same time', 400);
    }
    this.logger.log(`Looking up associations for email: ${email}`);

    const hyatusUser = await this.findHyatusUserByEmail(email);

    const userId = user_id ?? hyatusUser?.hyatus_user_id ?? null;

    const allEmails = userId
      ? await this.findAllEmailsForUser(userId)
      : [email];

    this.logger.log(
      `Emails associated with user: ${JSON.stringify(allEmails)}`,
    );

    const allStripeCustomers = await this.fetchStripeCustomers(allEmails);

    this.logger.log(
      `Stripe customers found: ${JSON.stringify(allStripeCustomers, null, 2)}`,
    );

    const allCustomerIds = allStripeCustomers.map((c) => c.id);

    const paymentsForCustomers =
      await this.fetchStripePaymentsByCustomerIds(allCustomerIds);

    const fingerprints = this.extractFingerprints(paymentsForCustomers);

    this.logger.log(`Extracted fingerprints: ${JSON.stringify(fingerprints)}`);

    const reservationIds = userId ? await this.findReservationIds(userId) : [];

    const paymentsForReservations =
      await this.findPaymentsByReservationIds(reservationIds);

    const banlists = await this.stripe.radar.valueLists.list({ limit: 100 });

    this.emailListId = banlists.data.find(
      (l) => l.alias === this.emailListAlias,
    )?.id;
    this.fingerprintListId = banlists.data.find(
      (l) => l.alias === this.fingerprintListAlias,
    )?.id;
    this.customerIdListId = banlists.data.find(
      (l) => l.alias === this.customerIdListAlias,
    )?.id;

    const result = {
      ban,
      emails: allEmails,
      fingerprints,
      customerIds: allCustomerIds,
      userId,
      stripeCustomers: allStripeCustomers,
      paymentsForCustomers,
      reservations: reservationIds,
      paymentsForReservations,
    };

    if (ban) {
      this.logger.warn(`Executing ban: ${JSON.stringify(result)}`);
      const banResult = await this.executeBan(result);
      this.logger.warn(`Ban result: ${JSON.stringify(banResult)}`);
    }
    if (unban) {
      this.logger.warn(`Executing unban: ${JSON.stringify(result)}`);
      const unbanResult = await this.executeUnBan(result);
      this.logger.warn(`Ban result: ${JSON.stringify(unbanResult)}`);
    }

    return result;
  }

  async executeBan(banData: {
    emails: string[];
    fingerprints: string[];
    customerIds: string[];
    userId: number | null;
  }) {
    const results = {
      blockedFingerprints: [] as string[],
      blockedEmails: [] as string[],
      errors: [] as { type: string; value: string; error: string }[],
    };

    this.logger.warn(`Starting ban process for: ${JSON.stringify(banData)}`);

    for (const fp of banData.fingerprints) {
      try {
        const res = await this.addFingerprintToBlocklist(fp);
        this.logger.log(`Fingerprint added ${fp}: ${JSON.stringify(res)}`);
        results.blockedFingerprints.push(fp);
      } catch (e) {
        this.logger.error(`Failed to ban fingerprint ${fp}: ${e.message}`);
        results.errors.push({
          type: 'fingerprint',
          value: fp,
          error: e.message,
        });
      }
    }

    for (const email of banData.emails) {
      try {
        const res = await this.addEmailToBlocklist(email);
        this.logger.log(`Email added ${email}: ${JSON.stringify(res)}`);
        results.blockedEmails.push(email);
      } catch (e) {
        this.logger.error(`Failed to ban email ${email}: ${e.message}`);
        results.errors.push({ type: 'email', value: email, error: e.message });
      }
    }

    for (const customerId of banData.customerIds) {
      try {
        const res = await this.addCustomerIdToBlocklist(customerId);
        this.logger.log(
          `CustomerId added ${customerId}: ${JSON.stringify(res)}`,
        );
        results.blockedEmails.push(customerId);
      } catch (e) {
        this.logger.error(
          `Failed to ban CustomerId ${customerId}: ${e.message}`,
        );
        results.errors.push({
          type: 'customerId',
          value: customerId,
          error: e.message,
        });
      }
    }

    return results;
  }

  async executeUnBan(banData: {
    emails: string[];
    fingerprints: string[];
    customerIds: string[];
    userId: number | null;
  }) {
    const results = {
      unBlockedFingerprints: [] as string[],
      unBlockedEmails: [] as string[],
      unBlockedCustomerIds: [] as string[],
      errors: [] as { type: string; value: string; error: string }[],
    };

    this.logger.warn(`Starting unBan process for: ${JSON.stringify(banData)}`);

    for (const fp of banData.fingerprints) {
      try {
        const res = await this.removeFingerprintFromBlocklist(fp);
        this.logger.log(`Fingerprint removed ${fp}: ${JSON.stringify(res)}`);
        results.unBlockedFingerprints.push(fp);
      } catch (e) {
        this.logger.error(`Failed to remove fingerprint ${fp}: ${e.message}`);
        results.errors.push({
          type: 'fingerprint',
          value: fp,
          error: e.message,
        });
      }
    }

    for (const email of banData.emails) {
      try {
        const res = await this.removeEmailFromBlocklist(email);
        this.logger.log(`Email removed ${email}: ${JSON.stringify(res)}`);
        results.unBlockedEmails.push(email);
      } catch (e) {
        this.logger.error(`Failed to unBan email ${email}: ${e.message}`);
        results.errors.push({ type: 'email', value: email, error: e.message });
      }
    }

    for (const customerId of banData.customerIds) {
      try {
        const res = await this.removeCustomerIdFromBlocklist(customerId);
        this.logger.log(
          `CustomerId removed ${customerId}: ${JSON.stringify(res)}`,
        );
        results.unBlockedEmails.push(customerId);
      } catch (e) {
        this.logger.error(
          `Failed to unban CustomerId ${customerId}: ${e.message}`,
        );
        results.errors.push({
          type: 'customerId',
          value: customerId,
          error: e.message,
        });
      }
    }

    return results;
  }

  async addFingerprintToBlocklist(fingerprint: string) {
    this.logger.log(
      `Adding fingerprint ${fingerprint} to existing list ${this.fingerprintListAlias}`,
    );

    return await this.stripe.radar.valueListItems.create({
      value_list: this.fingerprintListId,
      value: fingerprint,
    });
  }

  async addEmailToBlocklist(email: string) {
    this.logger.log(
      `Adding email ${email} to existing list ${this.emailListAlias}`,
    );

    return await this.stripe.radar.valueListItems.create({
      value_list: this.emailListId,
      value: email,
    });
  }

  async addCustomerIdToBlocklist(customerId: string) {
    this.logger.log(
      `Adding customer ${customerId} to existing list ${this.customerIdListAlias}`,
    );

    return await this.stripe.radar.valueListItems.create({
      value_list: this.customerIdListId,
      value: customerId,
    });
  }
  async removeFingerprintFromBlocklist(fingerprint: string) {
    this.logger.log(
      `Removing fingerprint ${fingerprint} from list ${this.fingerprintListAlias}`,
    );

    const fingerList = await this.stripe.radar.valueListItems.list({
      value: fingerprint,
      value_list: this.fingerprintListId,
    });

    const fingerprintId = fingerList.data.find((l) => l.value === fingerprint);

    return this.stripe.radar.valueListItems.del(fingerprintId?.id);
  }

  async removeEmailFromBlocklist(email: string) {
    this.logger.log(`Removing Email ${email} from list ${this.emailListAlias}`);

    const emailList = await this.stripe.radar.valueListItems.list({
      value: email,
      value_list: this.emailListId,
    });

    const emailId = emailList.data.find((l) => l.value === email);

    return this.stripe.radar.valueListItems.del(emailId?.id);
  }

  async removeCustomerIdFromBlocklist(customerId: string) {
    this.logger.log(
      `Removing CustomerId ${customerId} from list ${this.customerIdListAlias}`,
    );

    const customerIdList = await this.stripe.radar.valueListItems.list({
      value: customerId,
      value_list: this.customerIdListId,
    });

    const customerIds = customerIdList.data.find((l) => l.value === customerId);

    return this.stripe.radar.valueListItems.del(customerIds?.id);
  }

  extractFingerprints(charges: any[]) {
    const fp = [];

    for (const ch of charges) {
      const pm = ch.payment_method_details;
      if (!pm) continue;

      if (pm.card?.fingerprint) fp.push(pm.card.fingerprint);
      if (pm.us_bank_account?.fingerprint)
        fp.push(pm.us_bank_account.fingerprint);
      if (pm.link?.fingerprint) fp.push(pm.link.fingerprint);
    }

    return [...new Set(fp)];
  }

  async findAllEmailsForUser(userId: number) {
    const rows = await this.dataSource.query(
      `SELECT value as email FROM contacts WHERE hyatus_user_id = ? AND type = 'email'`,
      [userId],
    );
    return rows.map((r) => r.email).filter(Boolean);
  }

  async fetchStripeCustomers(emails: string[]) {
    const out = [];

    for (const mail of emails) {
      const res = await this.stripe.customers.list({
        email: mail,
        limit: 100,
      });

      this.logger.log(`Stripe lookup ${mail}: ${res.data.length} customers`);

      out.push(...res.data);
    }

    return out;
  }

  async fetchStripePaymentsByCustomerIds(ids: string[]) {
    const out = [];

    for (const id of ids) {
      const charges = await this.stripe.charges.list({
        customer: id,
        limit: 100,
      });

      this.logger.log(`Charges for ${id}: ${charges.data.length}`);

      out.push(...charges.data);
    }

    return out;
  }

  async findHyatusUserByEmail(email: string) {
    const rows = await this.dataSource.query(
      `SELECT * FROM contacts WHERE value = ? AND type = 'email' LIMIT 1`,
      [email],
    );
    return rows[0] ?? null;
  }

  async findReservationIds(userId: number) {
    const rows = await this.dataSource.query(
      `SELECT reservation_id FROM reservations WHERE user_id = ?`,
      [userId],
    );
    return rows.map((r) => r.reservation_id);
  }

  async findPaymentsByReservationIds(ids: string[]) {
    if (!ids.length) return [];
    const placeholders = ids.map(() => '?').join(',');
    return await this.dataSource.query(
      `SELECT * FROM payments WHERE reservation_id IN (${placeholders})`,
      ids,
    );
  }
}
