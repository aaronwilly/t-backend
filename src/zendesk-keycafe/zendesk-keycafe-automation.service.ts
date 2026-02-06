import { Injectable, OnModuleInit, Inject, forwardRef } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { HttpService } from '@nestjs/axios';
import * as moment from 'moment-timezone';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Cron } from '@nestjs/schedule';
import {
  KeyMapping,
  KeyMappingDocument,
} from '../zendesk-apartment-view/schema/internal_key_mapping.schema';
import {
  KeycafeEvent,
  KeycafeEventDocument,
} from './schema/keycafe-event.schema';
import {
  KeycafeAlertLog,
  KeycafeAlertLogDocument,
  KeycafeSuppressionRule,
  KeycafeSuppressionRuleDocument,
} from './schema/keycafe-alerts.schema';
import {
  KeycafeKeyTag,
  KeycafeKeyTagDocument,
} from './schema/keycafe-key-tags.schema';
import {
  BuildingBoxMapping,
  BuildingBoxMappingDocument,
} from './schema/building-box-mapping.schema';
import { keys, Environment } from '../configs/keys';
import { ZendeskKeycafeService } from './zendesk-keycafe.service';

@Injectable()
export class KeycafeAutomationService implements OnModuleInit {
  constructor(
    private dataSource: DataSource,
    private readonly httpService: HttpService,
    @Inject(forwardRef(() => ZendeskKeycafeService))
    private readonly keycafeService: ZendeskKeycafeService,
    @InjectModel(KeyMapping.name, 'zendesk')
    private keycafeMappingModal: Model<KeyMappingDocument>,
    @InjectModel(KeycafeEvent.name, 'zendesk')
    private keycafeEventModel: Model<KeycafeEventDocument>,
    @InjectModel(KeycafeAlertLog.name, 'zendesk')
    private keycafeAlertLogModel: Model<KeycafeAlertLogDocument>,
    @InjectModel(KeycafeSuppressionRule.name, 'zendesk')
    private suppressionRuleModel: Model<KeycafeSuppressionRuleDocument>,
    @InjectModel(KeycafeKeyTag.name, 'zendesk')
    private keyTagModel: Model<KeycafeKeyTagDocument>,
    @InjectModel(BuildingBoxMapping.name, 'zendesk')
    private buildingBoxMappingModel: Model<BuildingBoxMappingDocument>,
  ) {}

  async onModuleInit() {}

  /**
   * Check if Slack notifications are globally enabled
   */
  private async isSlackEnabled(): Promise<boolean> {
    try {
      const setting = await this.keycafeAlertLogModel.db
        .collection('keycafe_settings')
        .findOne({ key: 'slack_notifications' });

      // Default to true if not set
      return setting?.enabled !== false;
    } catch (err) {
      console.error('Error checking Slack setting:', err);
      return true; // Default to enabled on error
    }
  }

  private async postSlackAlert(
    message: string,
    channel_name: string = 'critical-errors',
  ) {
    try {
      // Check global Slack toggle
      const slackEnabled = await this.isSlackEnabled();
      if (!slackEnabled) {
        console.log('Slack notifications disabled globally - skipping alert');
        return;
      }

      await this.httpService.axiosRef.post(
        'https://api.gptpricing.com/notifications/slack',
        { channelName: channel_name, message },
        {
          timeout: 10000,
          headers: {
            'x-auth-key': 'fwkh2398yh2l*fkhwjlb_fwe+fwkjf23',
          },
        },
      );
    } catch (err) {
      console.error('Slack alert failed:', err?.response?.data || err.message);
    }
  }

  private async alertAlreadySent(
    type: string,
    resId: string,
  ): Promise<boolean> {
    const count = await this.keycafeAlertLogModel.countDocuments({
      reservation_id: resId,
      type,
    });
    return count >= 3;
  }

  /**
   * Check if an alert should be suppressed based on active rules
   */
  private async isAlertSuppressed(
    alertType: string,
    internalName: string,
    keyId: number,
    building?: string,
    city?: string,
  ): Promise<boolean> {
    const now = new Date();

    // Check for matching suppression rules
    const rule = await this.suppressionRuleModel.findOne({
      alert_type: alertType,
      is_active: true,
      $or: [
        { expires_at: { $exists: false } },
        { expires_at: null },
        { expires_at: { $gt: now } },
      ],
      $and: [
        {
          $or: [
            { internal_name: { $exists: false } },
            { internal_name: null },
            { internal_name: internalName },
          ],
        },
        {
          $or: [
            { key_id: { $exists: false } },
            { key_id: null },
            { key_id: keyId },
          ],
        },
        {
          $or: [
            { building: { $exists: false } },
            { building: null },
            { building: building },
          ],
        },
        {
          $or: [{ city: { $exists: false } }, { city: null }, { city: city }],
        },
      ],
    });

    return !!rule;
  }

  /**
   * Create or update an alert with automatic suppression check
   * Returns whether the alert should send Slack notification
   */
  private async createOrUpdateAlert(
    type: string,
    resId: string | null,
    message: string,
    internal_name: string,
    key_id: number,
    city?: string,
    building?: string,
  ): Promise<boolean> {
    // Check if alert should be suppressed
    const isSuppressed = await this.isAlertSuppressed(
      type,
      internal_name,
      key_id,
      building,
      city,
    );

    const status = isSuppressed ? 'suppressed' : 'active';

    // Create or update alert
    await this.keycafeAlertLogModel.updateOne(
      {
        reservation_id: resId,
        type,
        internal_name,
      },
      {
        $set: {
          reservation_id: resId,
          type,
          internal_name,
          key_id,
          message,
          city,
          building,
          status,
          slack_enabled: !isSuppressed,
        },
        $inc: { count: 1 },
      },
      { upsert: true },
    );

    // Return true if Slack should be sent (not suppressed)
    return !isSuppressed;
  }

  private async markAlertSent(
    type: string,
    resId: string,
    message: string,
    internal_name: string,
    key_id: number,
  ) {
    await this.keycafeAlertLogModel.updateOne(
      { reservation_id: resId, type },
      {
        $set: { reservation_id: resId, type, internal_name, key_id, message },
        $inc: { count: 1 },
      },
      { upsert: true },
    );
  }

  async handleKeycafeEvent(event: KeycafeEventDocument) {
    if (!['PICKUP', 'DROPOFF'].includes(event.type)) return;

    const internalName = await this.getInternalNameFromKeyId(event.keyId);
    if (!internalName) return;
    const result = await this.dataSource.query(
      `SELECT ma.city FROM apartment_attributes aa
       INNER JOIN multiunit_attributes ma on aa.multiunit_id = ma.multiunit_id
        WHERE aa.internal_name = ?`,
      [internalName],
    );
    const channel_name = this.convertCityToChannelName(result[0].city);
    const date = moment(event.dateCreated)
      .tz('America/New_York')
      .format('YYYY-MM-DD');

    if (event.type === 'PICKUP') {
      const todayRes = await this.findReservationByDate(
        internalName,
        date,
        'checkin',
      );
      if (todayRes) {
        await this.dataSource.query(
          `UPDATE reservations SET key_cafe_retrieved = 1 WHERE reservation_id = ?`,
          [todayRes.reservation_id],
        );
        await this.dataSource.query(
          `UPDATE perm_res SET guest_arrived_summary = 1 WHERE reservation_id = ?`,
          [todayRes.reservation_id],
        );
        return;
      }

      const yesterday = moment(date).subtract(1, 'day').format('YYYY-MM-DD');
      const yesterdayRes = await this.findReservationByDate(
        internalName,
        yesterday,
        'checkin',
      );

      if (yesterdayRes) {
        await this.dataSource.query(
          `UPDATE reservations SET key_cafe_retrieved = 1 WHERE reservation_id = ?`,
          [yesterdayRes.reservation_id],
        );
        await this.dataSource.query(
          `UPDATE perm_res SET guest_arrived_summary = 1 WHERE reservation_id = ?`,
          [yesterdayRes.reservation_id],
        );
        return;
      }
      await this.postSlackAlert(
        `⚠️ Key picked up for ${internalName}, but no check-in found for today or yesterday.`,
        channel_name,
      );
    }

    if (event.type === 'DROPOFF') {
      const todayRes = await this.findReservationByDate(
        internalName,
        date,
        'checkout',
      );
      if (todayRes) {
        await this.dataSource.query(
          `UPDATE reservations SET key_cafe_dropped = 1 WHERE reservation_id = ?`,
          [todayRes.reservation_id],
        );

        // Check if there's a check-in reservation for today and mark as awaiting guest if after 12 PM
        const currentHour = moment(event.dateCreated)
          .tz('America/New_York')
          .hour();
        if (currentHour >= 12) {
          const checkinRes = await this.findReservationByDate(
            internalName,
            date,
            'checkin',
          );
          if (checkinRes) {
            await this.markKeyAsAwaitingGuest(checkinRes.reservation_id);
          }
        }
        return;
      }

      // Check if this is a manual key addition (DROPOFF without checkout)
      // This could be a manual addition via portal, so check for any checkout today
      await this.handleManualKeyAddition(event.keyId, internalName);

      // Get unit occupancy context for enhanced alert
      const occupancyContext = await this.getUnitOccupancyContext(internalName);
      let message = `⚠️ Key dropped off for ${internalName}, but no checkout found for today.`;

      if (occupancyContext.isOccupied) {
        if (occupancyContext.category === 'occupied') {
          message += ` Unit currently occupied by ${occupancyContext.guestName}, checkout ${occupancyContext.checkoutDate}.`;
        } else if (occupancyContext.category === 'arriving_today') {
          message += ` New guest ${occupancyContext.guestName} arriving today, checkout ${occupancyContext.checkoutDate}.`;
        }
      } else {
        message += ` Unit vacant since ${occupancyContext.lastCheckoutDate}.`;
      }

      await this.postSlackAlert(message, channel_name);
    }
  }

  private async findReservationByDate(
    internalName: string,
    date: string,
    type: 'checkin' | 'checkout',
  ): Promise<{ reservation_id: string } | null> {
    const column = type === 'checkin' ? 'date_from' : 'date_to';

    const result = await this.dataSource.query(
      `SELECT r.reservation_id FROM reservations r WHERE r.property_id = ? AND r.${column} = ? AND r.reservation_status = 'active' LIMIT 1`,
      [internalName, date],
    );

    return result[0] ?? null;
  }

  private async getInternalNameFromKeyId(
    keyId: number,
  ): Promise<string | null> {
    const mapping = await this.keycafeMappingModal.findOne({
      keycafe_key_id: keyId.toString(),
    });
    return mapping?.internal_name ?? null;
  }

  private async getKeyCafeIdFromInternalName(
    internal_name: string,
  ): Promise<string | null> {
    const mapping = await this.keycafeMappingModal.findOne({ internal_name });
    return mapping?.keycafe_key_id ?? null;
  }

  private async getKeyDetailsFromKeycafe(keyId: number): Promise<any | null> {
    try {
      const res = await this.httpService.axiosRef.get(
        `${process.env.KEYCAFE_BASE_URL}/bin`,
        {
          headers: {
            Authorization: this.getBasicAuthHeader(),
            Accept: 'application/json',
          },
        },
      );
      const bins = res.data || [];
      return bins.find((bin: any) => bin.key?.id == keyId) ?? null;
    } catch (err) {
      console.error(
        'Keycafe bin fetch failed:',
        err?.response?.data || err.message,
      );
      return null;
    }
  }

  private getBasicAuthHeader(): string {
    const encoded = Buffer.from(
      `${process.env.KEYCAFE_EMAIL}/token:${process.env.KEYCAFE_TOKEN}`,
    ).toString('base64');
    return `Basic ${encoded}`;
  }

  private async wasKeyPickedUpToday(
    keyId: number,
    date: string,
  ): Promise<boolean> {
    const startOfDay = moment
      .tz(`${date} 00:00:00`, 'America/New_York')
      .toISOString();
    const endOfDay = moment
      .tz(`${date} 23:59:59`, 'America/New_York')
      .toISOString();

    const result = await this.keycafeEventModel
      .findOne({
        keyId,
        type: 'PICKUP',
        dateCreated: { $gte: new Date(startOfDay), $lte: new Date(endOfDay) },
      })
      .lean();
    return !!result;
  }

  /**
   * Check if key was in bin (DROPOFF event) after 12 PM today
   * This indicates the key is awaiting guest pickup
   */
  private async wasKeyInBinAfter12PM(
    keyId: number,
    date: string,
  ): Promise<boolean> {
    const twelvePM = moment
      .tz(`${date} 12:00:00`, 'America/New_York')
      .toISOString();
    const endOfDay = moment
      .tz(`${date} 23:59:59`, 'America/New_York')
      .toISOString();

    const result = await this.keycafeEventModel
      .findOne({
        keyId,
        type: 'DROPOFF',
        dateCreated: { $gte: new Date(twelvePM), $lte: new Date(endOfDay) },
      })
      .lean();
    return !!result;
  }

  /**
   * Check if key was dropped off (DROPOFF event) anytime today
   * This indicates checkout completion
   */
  private async wasKeyDroppedOffToday(
    keyId: number,
    date: string,
  ): Promise<boolean> {
    const startOfDay = moment
      .tz(`${date} 00:00:00`, 'America/New_York')
      .toISOString();
    const endOfDay = moment
      .tz(`${date} 23:59:59`, 'America/New_York')
      .toISOString();

    const result = await this.keycafeEventModel
      .findOne({
        keyId,
        type: 'DROPOFF',
        dateCreated: { $gte: new Date(startOfDay), $lte: new Date(endOfDay) },
      })
      .lean();
    return !!result;
  }

  /**
   * Check if key had any movement (DROPOFF then PICKUP) indicating guest retrieval
   * Key must have been dropped off first, then picked up
   */
  private async wasKeyRetrievedByGuest(
    keyId: number,
    date: string,
  ): Promise<boolean> {
    const startOfDay = moment
      .tz(`${date} 00:00:00`, 'America/New_York')
      .toISOString();
    const endOfDay = moment
      .tz(`${date} 23:59:59`, 'America/New_York')
      .toISOString();

    // Check if there was a DROPOFF event first
    const dropoffEvent = await this.keycafeEventModel
      .findOne({
        keyId,
        type: 'DROPOFF',
        dateCreated: { $gte: new Date(startOfDay), $lte: new Date(endOfDay) },
      })
      .lean();

    if (!dropoffEvent) return false;

    // Check if there was a PICKUP event after the DROPOFF
    const pickupEvent = await this.keycafeEventModel
      .findOne({
        keyId,
        type: 'PICKUP',
        dateCreated: {
          $gt: new Date(dropoffEvent.dateCreated),
          $lte: new Date(endOfDay),
        },
      })
      .lean();

    return !!pickupEvent;
  }

  @Cron('0 * * * *') // every hour
  async checkKeyDropoffCompliance() {
    // Skip cron execution in development environment
    if (keys.environment === Environment.Development) {
      console.log(
        'Skipping checkKeyDropoffCompliance - Development environment',
      );
      return;
    }

    const now = moment().tz('America/New_York');
    const today = now.format('YYYY-MM-DD');
    const currentHour = now.hour(); // current hour in 0-23

    // Only send alerts if it's 4 PM (16:00) or later
    if (currentHour < 16) return;
    const reservations = await this.dataSource.query(
      `
      SELECT r.reservation_id, r.property_id, ma.checkout_time, ma.city, r.key_cafe_dropped, r.key_cafe_retrieved, b.building_name
      FROM reservations r
      INNER JOIN apartment_attributes aa ON r.property_id = aa.internal_name
      INNER JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
      LEFT JOIN buildings b ON b.building_name = ma.multi_building
      WHERE r.date_to = ? AND r.reservation_status = 'active'
      `,
      [today],
    );

    for (const res of reservations) {
      // Skip if key_cafe_dropped is already marked as true
      if (res.key_cafe_dropped === 1) continue;

      // Skip if key_cafe_retrieved is marked as true (guest retrieved key, so no dropoff alert needed)
      if (res.key_cafe_retrieved === 1) continue;

      const checkoutTime = res.checkout_time || '11:00:00';
      const checkoutMoment = moment
        .tz(`${today} ${checkoutTime}`, 'America/New_York')
        .add(1, 'hour');
      if (now.isBefore(checkoutMoment)) continue; //  not yet 1 hour past checkout

      const keyId = await this.getKeyCafeIdFromInternalName(res.property_id);
      if (!keyId) continue;

      // First check logs for dropoff events today
      const wasDroppedOffInLogs = await this.wasKeyDroppedOffToday(
        +keyId,
        today,
      );
      if (wasDroppedOffInLogs) {
        // Key was dropped off according to logs, mark as dropped off
        await this.markKeyAsDroppedOff(res.reservation_id);
        continue;
      }

      // Fallback to current bin status check
      const isKeyInBin = await this.getKeyDetailsFromKeycafe(+keyId);
      if (isKeyInBin) {
        // Key is in bin, mark as dropped off
        await this.markKeyAsDroppedOff(res.reservation_id);
      } else {
        // IMPORTANT: Check if key was dropped off AND then picked up by early check-in guest
        // This prevents false alerts when checkout dropped off key but new guest picked it up early
        const wasKeyRetrievedAfterDropoff = await this.wasKeyRetrievedByGuest(
          +keyId,
          today,
        );
        if (wasKeyRetrievedAfterDropoff) {
          // Key was dropped off and then picked up by early check-in guest
          await this.markKeyAsDroppedOff(res.reservation_id);
          console.log(
            `✓ ${res.property_id} - Key was dropped off then picked up by early check-in guest`,
          );
          continue;
        }

        // Key not in bin and no dropoff logs, send alert if not already sent
        const alreadySent = await this.alertAlreadySent(
          'CHECKOUT_MISSED',
          res.reservation_id,
        );
        if (!alreadySent) {
          // Check unit occupancy status and get additional context
          const occupancyContext = await this.getUnitOccupancyContext(
            res.property_id,
          );
          let message = `🚨 Key not dropped off after checkout for ${res.property_id} (res ID: ${res.reservation_id})`;

          if (occupancyContext.isOccupied) {
            if (occupancyContext.category === 'occupied') {
              message += ` - Unit currently occupied by ${occupancyContext.guestName}, checkout ${occupancyContext.checkoutDate}`;
            } else if (occupancyContext.category === 'arriving_today') {
              message += ` - New guest ${occupancyContext.guestName} arriving today, checkout ${occupancyContext.checkoutDate}`;
            }
          } else {
            message += ` - Unit vacant since ${occupancyContext.lastCheckoutDate}`;
          }

          // Create/update alert with suppression check
          const shouldSendSlack = await this.createOrUpdateAlert(
            'CHECKOUT_MISSED',
            res.reservation_id,
            message,
            res.property_id,
            +keyId,
            res.city,
            res.building_name,
          );

          // Only send Slack if not suppressed
          if (shouldSendSlack) {
            const channel_name = this.convertCityToChannelName(res.city);
            await this.postSlackAlert(message, channel_name);
          } else {
            console.log(
              `✓ Alert suppressed: ${res.property_id} - Key #${keyId}`,
            );
          }
        }
      }
    }
  }

  @Cron('0 * * * *') // every hour
  async checkKeyPreCheckinAvailability() {
    // Skip cron execution in development environment
    if (keys.environment === Environment.Development) {
      console.log(
        'Skipping checkKeyPreCheckinAvailability - Development environment',
      );
      return;
    }

    const now = moment().tz('America/New_York');
    const currentHour = now.hour(); // current hour in 0-23

    const today = now.format('YYYY-MM-DD');

    const reservations = await this.dataSource.query(
      `
      SELECT r.reservation_id, r.property_id, r.key_cafe_retrieved, r.key_cafe_awaiting_guest, ma.city
      FROM reservations r
      INNER JOIN apartment_attributes aa on r.property_id = aa.internal_name
      INNER JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
      WHERE r.date_from = ? AND r.reservation_status = 'active'
    `,
      [today],
    );

    for (const res of reservations) {
      const keyId = await this.getKeyCafeIdFromInternalName(res.property_id);
      if (!keyId) continue;

      // Check if key should be marked as awaiting guest (after 12 PM)
      if (currentHour >= 12 && !res.key_cafe_awaiting_guest) {
        // First check logs for dropoff events after 12 PM
        const wasInBinAfter12PM = await this.wasKeyInBinAfter12PM(
          +keyId,
          today,
        );
        if (wasInBinAfter12PM) {
          await this.markKeyAsAwaitingGuest(res.reservation_id);
          continue;
        }

        // Fallback to current bin status check
        const isKeyInBin = await this.getKeyDetailsFromKeycafe(+keyId);
        if (isKeyInBin) {
          await this.markKeyAsAwaitingGuest(res.reservation_id);
          continue;
        }
      }

      // Check if key was retrieved by guest (if awaiting guest but not yet marked as retrieved)
      if (res.key_cafe_awaiting_guest && !res.key_cafe_retrieved) {
        // First check logs for guest retrieval pattern (dropoff then pickup)
        const wasRetrievedInLogs = await this.wasKeyRetrievedByGuest(
          +keyId,
          today,
        );
        if (wasRetrievedInLogs) {
          await this.dataSource.query(
            `UPDATE reservations SET key_cafe_retrieved = 1 WHERE reservation_id = ?`,
            [res.reservation_id],
          );
          await this.dataSource.query(
            `UPDATE perm_res SET guest_arrived_summary = 1 WHERE reservation_id = ?`,
            [res.reservation_id],
          );
          continue;
        }

        // Fallback to current bin status + pickup logs check
        const isKeyInBin = await this.getKeyDetailsFromKeycafe(+keyId);
        if (!isKeyInBin) {
          const wasPickedUpToday = await this.wasKeyPickedUpToday(
            +keyId,
            today,
          );
          if (wasPickedUpToday) {
            await this.dataSource.query(
              `UPDATE reservations SET key_cafe_retrieved = 1 WHERE reservation_id = ?`,
              [res.reservation_id],
            );
            await this.dataSource.query(
              `UPDATE perm_res SET guest_arrived_summary = 1 WHERE reservation_id = ?`,
              [res.reservation_id],
            );
            continue;
          }
        }
      }

      // Only send alerts if it's 4 PM (16:00) or later and key is not awaiting guest
      if (
        currentHour >= 16 &&
        !res.key_cafe_awaiting_guest &&
        !res.key_cafe_retrieved
      ) {
        // IMPORTANT: Check if guest already picked up the key early (before 12 PM)
        // This prevents false alerts when guest checks in early
        const wasPickedUpEarly = await this.wasKeyPickedUpToday(+keyId, today);
        if (wasPickedUpEarly) {
          // Guest picked up key early, mark as retrieved
          await this.dataSource.query(
            `UPDATE reservations SET key_cafe_retrieved = 1 WHERE reservation_id = ?`,
            [res.reservation_id],
          );
          await this.dataSource.query(
            `UPDATE perm_res SET guest_arrived_summary = 1 WHERE reservation_id = ?`,
            [res.reservation_id],
          );
          console.log(
            `✓ ${res.property_id} - Guest picked up key early (before 4 PM)`,
          );
          continue;
        }

        const alreadySent = await this.alertAlreadySent(
          'CHECKIN_KEY_MISSING',
          res.reservation_id,
        );
        if (!alreadySent) {
          const message = `🚨 Key not in bin for pre-checkin at ${currentHour} for ${res.property_id} (res ID: ${res.reservation_id}). Guest might arrive and find no key.`;

          // Create/update alert with suppression check
          const shouldSendSlack = await this.createOrUpdateAlert(
            'CHECKIN_KEY_MISSING',
            res.reservation_id,
            message,
            res.property_id,
            +keyId,
            res.city,
            res.building_name,
          );

          // Only send Slack if not suppressed
          if (shouldSendSlack) {
            const channel_name = this.convertCityToChannelName(res.city);
            await this.postSlackAlert(message, channel_name);
          } else {
            console.log(
              `✓ Alert suppressed: ${res.property_id} - Key #${keyId}`,
            );
          }
        }
      }
    }
  }

  /**
   * Check for vacant units (no active reservation) that are available/bookable
   * but don't have a key in the KeyCafe box
   * This is less serious than a guest arriving with no key, but still needs attention
   * Runs hourly starting from 4 PM
   */
  @Cron('0 16-23 * * *') // Every hour from 4 PM to 11 PM
  async checkVacantUnitsWithoutKeys() {
    // Skip cron execution in development environment
    if (keys.environment === Environment.Development) {
      console.log(
        'Skipping checkVacantUnitsWithoutKeys - Development environment',
      );
      return;
    }

    const currentHour = moment().tz('America/New_York').hour();

    console.log(
      `[${currentHour}:00] Checking for vacant units without keys...`,
    );

    try {
      // Get all units with KeyCafe mappings that are truly vacant
      // A unit is vacant when it has NO reservation (active or Block) overlapping today
      // Using the same pattern as zendesk-units.service.ts trulyUnoccupiedUnits query
      const vacantUnitsQuery = `
        SELECT 
          aa.internal_name,
          aa.building,
          aa.unit_number,
          ma.city,
          ma.multiunit_id,
          aa.apartment_attributes_apt_ready
        FROM apartment_attributes aa
        INNER JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
        LEFT JOIN reservations r
          ON r.property_id = aa.internal_name
          AND r.date_from <= CURRENT_DATE
          AND r.date_to > CURRENT_DATE
          AND r.reservation_status IN ('active', 'Block')
        WHERE r.reservation_id IS NULL
          AND (ma.multi_show_admin_portal IS NULL OR ma.multi_show_admin_portal = 1)
          AND (aa.show_admin_portal IS NULL OR aa.show_admin_portal = 1)
          AND aa.apartment_attributes_apt_ready = 1
      `;

      const vacantUnits = await this.dataSource.query(vacantUnitsQuery);

      console.log(`Found ${vacantUnits.length} vacant units to check`);

      for (const unit of vacantUnits) {
        // Get KeyCafe ID for this unit
        const keyId = await this.getKeyCafeIdFromInternalName(
          unit.internal_name,
        );
        if (!keyId) {
          // Unit doesn't have a KeyCafe mapping, skip
          continue;
        }

        // Check if key is in the bin
        const isKeyInBin = await this.getKeyDetailsFromKeycafe(+keyId);

        if (!isKeyInBin) {
          // Vacant unit without key in box - send alert
          const alertType = 'VACANT_UNIT_NO_KEY';
          const alreadySent = await this.alertAlreadySentForProperty(
            alertType,
            unit.internal_name,
          );

          if (!alreadySent) {
            const message = `⚠️ Vacant unit ${unit.internal_name} (${unit.building}) is available for booking but has no key in KeyCafe box (Key ID: ${keyId}). This should be addressed to avoid future guest issues.`;

            console.log(`Alert: ${message}`);

            // Create/update alert with suppression check
            const shouldSendSlack = await this.createOrUpdateAlert(
              alertType,
              null, // No reservation ID for vacant units
              message,
              unit.internal_name,
              +keyId,
              unit.city,
              unit.building,
            );

            // Only send Slack if not suppressed
            if (shouldSendSlack) {
              const channel_name = this.convertCityToChannelName(unit.city);
              await this.postSlackAlert(message, channel_name);
            } else {
              console.log(
                `✓ Alert suppressed: ${unit.internal_name} - Key #${keyId}`,
              );
            }
          }
        }
      }

      console.log(`Completed vacant unit key check at ${currentHour}:00`);
    } catch (error) {
      console.error('Error checking vacant units without keys:', error);
    }
  }

  /**
   * Check if alert has been sent for a property (for vacant unit alerts without reservation_id)
   */
  private async alertAlreadySentForProperty(
    type: string,
    internalName: string,
  ): Promise<boolean> {
    const today = moment().tz('America/New_York').startOf('day').toDate();
    const count = await this.keycafeAlertLogModel.countDocuments({
      internal_name: internalName,
      type,
      createdAt: { $gte: today },
    });
    return count >= 1; // Only send once per day for vacant units
  }

  /**
   * Mark alert as sent for a property (for vacant unit alerts)
   */
  private async markAlertSentForProperty(
    type: string,
    internalName: string,
    message: string,
    keyId: number,
    city: string,
    building: string,
  ) {
    await this.keycafeAlertLogModel.updateOne(
      {
        internal_name: internalName,
        type,
        createdAt: {
          $gte: moment().tz('America/New_York').startOf('day').toDate(),
        },
      },
      {
        $set: {
          internal_name: internalName,
          type,
          key_id: keyId,
          message,
          city,
          building,
        },
        $inc: { count: 1 },
      },
      { upsert: true },
    );
  }

  /**
   * Mark a reservation as having the key dropped off
   */
  private async markKeyAsDroppedOff(reservationId: string): Promise<void> {
    try {
      await this.dataSource.query(
        'UPDATE reservations SET key_cafe_dropped = 1 WHERE reservation_id = ?',
        [reservationId],
      );
      console.log(`Marked reservation ${reservationId} as key dropped off`);
    } catch (error) {
      console.error(
        `Failed to mark reservation ${reservationId} as key dropped off:`,
        error,
      );
    }
  }

  /**
   * Mark a reservation as having a key awaiting the guest
   */
  private async markKeyAsAwaitingGuest(reservationId: string): Promise<void> {
    try {
      await this.dataSource.query(
        'UPDATE reservations SET key_cafe_awaiting_guest = 1 WHERE reservation_id = ?',
        [reservationId],
      );
      console.log(`Marked reservation ${reservationId} as key awaiting guest`);
    } catch (error) {
      console.error(
        `Failed to mark reservation ${reservationId} as key awaiting guest:`,
        error,
      );
    }
  }

  /**
   * Handle manual key addition to box - check if there's a checkout today and mark as dropped off
   * Also check for check-in reservations and mark as awaiting guest if after 12 PM
   * Enhanced with log-based detection for better accuracy
   */
  async handleManualKeyAddition(
    keyId: number,
    propertyId: string,
  ): Promise<void> {
    const today = moment().tz('America/New_York').format('YYYY-MM-DD');
    const currentHour = moment().tz('America/New_York').hour();

    try {
      // Check if there's a reservation checking out today for this property
      const checkoutReservation = await this.dataSource.query(
        `
        SELECT r.reservation_id, r.property_id
        FROM reservations r
        WHERE r.property_id = ? AND r.date_to = ? AND r.reservation_status = 'active'
        AND (r.key_cafe_dropped != 1 OR r.key_cafe_dropped IS NULL)
      `,
        [propertyId, today],
      );

      if (checkoutReservation && checkoutReservation.length > 0) {
        const res = checkoutReservation[0];

        // Check logs first to see if this was already recorded as a dropoff
        const wasDroppedOffInLogs = await this.wasKeyDroppedOffToday(
          keyId,
          today,
        );
        if (wasDroppedOffInLogs || true) {
          // Manual addition always counts as dropoff
          await this.markKeyAsDroppedOff(res.reservation_id);
          console.log(
            `Manual key addition detected - marked reservation ${res.reservation_id} as key dropped off`,
          );
        }
      }

      // Check if there's a check-in reservation today and mark as awaiting guest if after 12 PM
      if (currentHour >= 12) {
        const checkinReservation = await this.dataSource.query(
          `
          SELECT r.reservation_id, r.property_id
          FROM reservations r
          WHERE r.property_id = ? AND r.date_from = ? AND r.reservation_status = 'active'
          AND (r.key_cafe_awaiting_guest != 1 OR r.key_cafe_awaiting_guest IS NULL)
        `,
          [propertyId, today],
        );

        if (checkinReservation && checkinReservation.length > 0) {
          const res = checkinReservation[0];

          // Check if key was already marked as awaiting based on logs
          const wasInBinAfter12PM = await this.wasKeyInBinAfter12PM(
            keyId,
            today,
          );
          if (wasInBinAfter12PM) {
            // Manual addition after 12 PM counts as awaiting guest
            await this.markKeyAsAwaitingGuest(res.reservation_id);
            console.log(
              `Manual key addition detected - marked reservation ${res.reservation_id} as key awaiting guest`,
            );
          }
        }
      }
    } catch (error) {
      console.error('Error handling manual key addition:', error);
    }
  }

  /**
   * Enhanced method to check all three key states using comprehensive log analysis
   * This method can be called periodically to ensure all states are accurately detected
   */
  // @Cron('0 * * * *') // every hour
  async updateKeyStatesFromLogs(propertyId?: string): Promise<void> {
    // Skip cron execution in development environment
    if (keys.environment === Environment.Development) {
      console.log('Skipping updateKeyStatesFromLogs - Development environment');
      return;
    }

    const today = moment().tz('America/New_York').format('YYYY-MM-DD');
    const currentHour = moment().tz('America/New_York').hour();

    try {
      // Get all active reservations for today (both check-in and check-out)
      let query = `
        SELECT r.reservation_id, r.property_id, r.date_from, r.date_to, 
               r.key_cafe_dropped, r.key_cafe_retrieved, r.key_cafe_awaiting_guest
        FROM reservations r
        WHERE (r.date_from = ? OR r.date_to = ?) AND r.reservation_status = 'active'
      `;
      const params = [today, today];

      if (propertyId) {
        query += ' AND r.property_id = ?';
        params.push(propertyId);
      }

      const reservations = await this.dataSource.query(query, params);

      for (const res of reservations) {
        const keyId = await this.getKeyCafeIdFromInternalName(res.property_id);
        if (!keyId) continue;

        // Check and update dropped off status for checkout reservations
        if (res.date_to === today && !res.key_cafe_dropped) {
          const wasDroppedOff = await this.wasKeyDroppedOffToday(+keyId, today);
          if (wasDroppedOff) {
            await this.markKeyAsDroppedOff(res.reservation_id);
            console.log(
              `Log analysis: marked reservation ${res.reservation_id} as key dropped off`,
            );
          }
        }

        // Check and update awaiting guest status for check-in reservations (after 12 PM)
        if (
          res.date_from === today &&
          !res.key_cafe_awaiting_guest &&
          currentHour >= 12
        ) {
          const wasInBinAfter12PM = await this.wasKeyInBinAfter12PM(
            +keyId,
            today,
          );
          if (wasInBinAfter12PM) {
            await this.markKeyAsAwaitingGuest(res.reservation_id);
            console.log(
              `Log analysis: marked reservation ${res.reservation_id} as key awaiting guest`,
            );
          }
        }

        // Check and update retrieved status for check-in reservations
        if (
          res.date_from === today &&
          res.key_cafe_awaiting_guest &&
          !res.key_cafe_retrieved
        ) {
          const wasRetrieved = await this.wasKeyRetrievedByGuest(+keyId, today);
          if (wasRetrieved) {
            await this.dataSource.query(
              `UPDATE reservations SET key_cafe_retrieved = 1 WHERE reservation_id = ?`,
              [res.reservation_id],
            );
            await this.dataSource.query(
              `UPDATE perm_res SET guest_arrived_summary = 1 WHERE reservation_id = ?`,
              [res.reservation_id],
            );
            console.log(
              `Log analysis: marked reservation ${res.reservation_id} as key retrieved`,
            );
          }
        }
      }
    } catch (error) {
      console.error('Error updating key states from logs:', error);
    }
  }

  private async getUnitOccupancyContext(propertyId: string): Promise<{
    isOccupied: boolean;
    category?: 'occupied' | 'arriving_today' | 'vacant';
    checkoutDate?: string;
    lastCheckoutDate?: string;
    guestName?: string;
  }> {
    try {
      // Get current reservation data using the same logic as zendesk-units service
      const reservationQuery = `
        SELECT 
          reservation_id, 
          date_from, 
          date_to, 
          reservation_status,
          name as guest_name,
          sur_name as guest_surname
        FROM reservations 
        WHERE property_id = ? 
          AND reservation_status = 'active'
          AND CURDATE() BETWEEN date_from AND date_to
        ORDER BY date_from DESC
        LIMIT 1
      `;

      const reservation = await this.dataSource.query(reservationQuery, [
        propertyId,
      ]);

      if (reservation && reservation.length > 0) {
        const res = reservation[0];
        const category = this.determineUnitCategory(res);

        if (category === 'occupied' || category === 'arriving_today') {
          const checkoutDate = new Date(res.date_to).toLocaleDateString(
            'en-US',
            {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            },
          );

          const guestName =
            `${res.guest_name || ''} ${res.guest_surname || ''}`.trim();

          return {
            isOccupied: true,
            category: category,
            checkoutDate: checkoutDate,
            guestName: guestName || 'Unknown Guest',
          };
        }
      }

      // Unit is vacant, find most recent confirmed checkout
      const lastCheckoutQuery = `
        SELECT MAX(date_to) as last_checkout
        FROM reservations 
        WHERE property_id = ? 
          AND reservation_status IN ('confirmed', 'active')
          AND date_to < CURDATE()
      `;

      const lastCheckout = await this.dataSource.query(lastCheckoutQuery, [
        propertyId,
      ]);

      let lastCheckoutDate = 'Unknown';
      if (
        lastCheckout &&
        lastCheckout.length > 0 &&
        lastCheckout[0].last_checkout
      ) {
        lastCheckoutDate = new Date(
          lastCheckout[0].last_checkout,
        ).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        });
      }

      return {
        isOccupied: false,
        category: 'vacant',
        lastCheckoutDate: lastCheckoutDate,
      };
    } catch (error) {
      console.error(
        `Error getting unit occupancy context for ${propertyId}:`,
        error,
      );
      return {
        isOccupied: false,
        category: 'vacant',
        lastCheckoutDate: 'Unknown',
      };
    }
  }

  private determineUnitCategory(unit): 'arriving_today' | 'occupied' | null {
    const today = new Date(
      new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }),
    );
    const currentHourEST = parseInt(
      new Date().toLocaleString('en-US', {
        timeZone: 'America/New_York',
        hour: 'numeric',
        hour12: false,
      }),
    );

    const dateFrom = unit.date_from ? new Date(unit.date_from) : null;
    const dateTo = unit.date_to ? new Date(unit.date_to) : null;

    const isValidReservation =
      !!unit.reservation_id &&
      unit.reservation_status === 'active' &&
      dateFrom &&
      dateTo;

    if (!isValidReservation) return null;

    const dateFromStr = dateFrom.toDateString();
    const dateToStr = dateTo.toDateString();
    const todayStr = today.toDateString();
    const yesterdayStr = new Date(Date.now() - 86400000).toDateString();

    // Check if guest is arriving today
    const isArrivingToday =
      dateFromStr === todayStr ||
      (dateFromStr === yesterdayStr && currentHourEST < 6);

    // Check if guest is checking out today
    const isCheckingOutToday = dateToStr === todayStr;

    // Determine occupancy based on checkout time logic:
    // - Show checkout guest until 12 PM on checkout day
    // - Show incoming guest starting at 12 PM on checkout day
    const isCurrentlyOccupied =
      dateFrom < today &&
      (dateTo > today || (isCheckingOutToday && currentHourEST < 12));

    // If it's checkout day and after 12 PM, prioritize incoming guest
    if (isCheckingOutToday && currentHourEST >= 12 && isArrivingToday) {
      return 'arriving_today';
    }

    if (isArrivingToday) return 'arriving_today';
    if (isCurrentlyOccupied) return 'occupied';

    return null;
  }

  convertCityToChannelName(city: string): string {
    if (!city) return 'critical-errors';
    if (city.includes('-')) {
      const parts = city.split('-');
      return `${parts[0][0]}${parts[1][0]}-ground-operations`;
    }
    return `${city.slice(0, 2)}-ground-operations`;
  }

  /**
   * Check if cleaner keys are present IN THE BOX for all buildings after 6 PM
   * At least one key with "cleaner" tag (or name containing "cleaner") must be physically in box
   * Runs hourly from 6 PM to 11 PM
   */
  @Cron('0 18-23 * * *') // Every hour from 6 PM to 11 PM
  async checkCleanerKeysPresent() {
    // Skip cron execution in development environment
    if (keys.environment === Environment.Development) {
      console.log('Skipping checkCleanerKeysPresent - Development environment');
      return;
    }

    const currentHour = moment().tz('America/New_York').hour();
    console.log(
      `[${currentHour}:00] Checking for cleaner keys IN BOXES for all buildings...`,
    );

    try {
      // Get all bins from KeyCafe with their current keys
      const bins = await this.keycafeService.getAllBoxes();

      // Get building-box mappings from MongoDB
      const buildingBoxMappings = await this.buildingBoxMappingModel
        .find()
        .lean();

      // Get all unique buildings
      const buildings = await this.dataSource.query(`
        SELECT DISTINCT ma.multi_building as building_name, ma.city
        FROM multiunit_attributes ma
        WHERE ma.multi_building IS NOT NULL 
          AND ma.multi_building != ''
          AND (ma.multi_show_admin_portal IS NULL OR ma.multi_show_admin_portal = 1)
        ORDER BY ma.multi_building
      `);

      console.log(
        `Checking ${buildings.length} buildings for cleaner keys IN BOXES`,
      );

      for (const building of buildings) {
        const buildingName = building.building_name;
        const city = building.city;

        // Get all box names for this building
        const boxesInBuilding = buildingBoxMappings
          .filter((m: any) => m.building_name === buildingName)
          .map((m: any) => m.box_name);

        if (boxesInBuilding.length === 0) {
          console.log(`No boxes mapped for ${buildingName}, skipping`);
          continue;
        }

        // Check if any bin in this building has a cleaner key IN IT
        const hasCleanerKeyInBox = await this.buildingHasKeyInBox(
          bins,
          boxesInBuilding,
          'cleaner',
        );

        if (!hasCleanerKeyInBox) {
          // No cleaner key IN BOX - create alert
          const alertType = 'CLEANER_KEY_MISSING';
          const alreadySent = await this.alertAlreadySentForBuilding(
            alertType,
            buildingName,
          );

          if (!alreadySent) {
            const message = `⚠️ No cleaner key found IN BOX at ${buildingName} after ${currentHour}:00. At least one key with "cleaner" tag should be physically present in a box.`;

            console.log(`Alert: ${message}`);

            // Create/update alert with suppression check
            const shouldSendSlack = await this.createOrUpdateAlert(
              alertType,
              null,
              message,
              buildingName,
              0,
              city,
              buildingName,
            );

            if (shouldSendSlack) {
              const channel_name = this.convertCityToChannelName(city);
              await this.postSlackAlert(message, channel_name);
            } else {
              console.log(
                `✓ Alert suppressed: ${buildingName} - Cleaner key missing`,
              );
            }
          }
        } else {
          console.log(`✓ ${buildingName} has cleaner key IN BOX`);
        }
      }

      console.log(`Completed cleaner key check at ${currentHour}:00`);
    } catch (error) {
      console.error('Error checking cleaner keys:', error);
    }
  }

  /**
   * Check if storage keys are present IN THE BOX for Montaje and Miscela after 5 PM
   * At least one key with "storage" tag (or name containing "storage") must be physically in box
   * Runs hourly from 5 PM to 11 PM
   */
  @Cron('0 17-23 * * *') // Every hour from 5 PM to 11 PM
  async checkStorageKeysPresent() {
    // Skip cron execution in development environment
    if (keys.environment === Environment.Development) {
      console.log('Skipping checkStorageKeysPresent - Development environment');
      return;
    }

    const currentHour = moment().tz('America/New_York').hour();
    console.log(
      `[${currentHour}:00] Checking for storage keys IN BOXES for Montaje and Miscela...`,
    );

    try {
      const requiredBuildings = ['Montaje', 'Miscela'];

      // Get all bins from KeyCafe with their current keys
      const bins = await this.keycafeService.getAllBoxes();
      // Get building-box mappings from MongoDB
      const buildingBoxMappings = await this.buildingBoxMappingModel
        .find()
        .lean();

      for (const buildingName of requiredBuildings) {
        const buildingInfo = await this.dataSource.query(
          `
          SELECT ma.city
          FROM multiunit_attributes ma
          WHERE ma.multi_building = ?
          LIMIT 1
        `,
          [buildingName],
        );
        if (!buildingInfo || buildingInfo.length === 0) {
          console.log(`Building ${buildingName} not found in database`);
          continue;
        }

        const city = buildingInfo[0].city;
        // Get all box names for this building
        const boxesInBuilding = buildingBoxMappings
          .filter((m: any) => m.building_name === buildingName)
          .map((m: any) => m.box_name);
        if (boxesInBuilding.length === 0) {
          console.log(`No boxes mapped for ${buildingName}, skipping`);
          continue;
        }

        // Check if any bin in this building has a storage key IN IT
        const hasStorageKeyInBox = await this.buildingHasKeyInBox(
          bins,
          boxesInBuilding,
          'storage',
        );
        if (!hasStorageKeyInBox) {
          // No storage key IN BOX - create alert
          const alertType = 'STORAGE_KEY_MISSING';
          const alreadySent = await this.alertAlreadySentForBuilding(
            alertType,
            buildingName,
          );

          if (!alreadySent) {
            const message = `⚠️ No storage key found IN BOX at ${buildingName} after ${currentHour}:00. At least one key with "storage" tag should be physically present in a box.`;

            console.log(`Alert: ${message}`);

            // Create/update alert with suppression check
            const shouldSendSlack = await this.createOrUpdateAlert(
              alertType,
              null,
              message,
              buildingName,
              0,
              city,
              buildingName,
            );

            if (shouldSendSlack) {
              const channel_name = this.convertCityToChannelName(city);
              await this.postSlackAlert(message, channel_name);
            } else {
              console.log(
                `✓ Alert suppressed: ${buildingName} - Storage key missing`,
              );
            }
          }
        } else {
          console.log(`✓ ${buildingName} has storage key IN BOX`);
        }
      }

      console.log(`Completed storage key check at ${currentHour}:00`);
    } catch (error) {
      console.error('Error checking storage keys:', error);
    }
  }

  /**
   * Get all bins from KeyCafe API with their current keys
   */

  /**
   * Check if a building has at least one key IN BOX with the specified tag
   * Uses hybrid approach: checks tags in database, falls back to name matching
   */
  private async buildingHasKeyInBox(
    bins: any[],
    boxNamesInBuilding: string[],
    requiredTag: string,
  ): Promise<boolean> {
    // Filter bins that belong to this building
    const buildingBins = bins.filter((bin: any) =>
      boxNamesInBuilding.includes(bin.binName),
    );

    // Check each bin to see if it has a key with the required tag
    for (const bin of buildingBins) {
      // Check if bin has a key (status FULL and currentKey exists)
      if (bin.status === 'FULL' && bin.currentKey) {
        const keyId = bin.currentKey.keyId;
        const keyName = bin.currentKey.label || '';

        // Check if key has tag in database
        const keyTags = await this.keyTagModel.findOne({ key_id: keyId });

        if (keyTags && keyTags.tags.includes(requiredTag)) {
          console.log(
            `Found key with "${requiredTag}" tag IN BOX: ${keyName} (ID: ${keyId})`,
          );
          return true;
        }

        // Fallback: check if name contains tag (case-insensitive)
        if (keyName.toLowerCase().includes(requiredTag.toLowerCase())) {
          console.log(
            `Found key with "${requiredTag}" in name IN BOX: ${keyName} (ID: ${keyId})`,
          );
          return true;
        }
      }
    }

    return false;
  }

  /**
   * Check if alert has been sent for a building today
   */
  private async alertAlreadySentForBuilding(
    type: string,
    buildingName: string,
  ): Promise<boolean> {
    const today = moment().tz('America/New_York').startOf('day').toDate();
    const count = await this.keycafeAlertLogModel.countDocuments({
      building: buildingName,
      type,
      createdAt: { $gte: today },
    });
    return count >= 1; // Only send once per day per building
  }

  /**
   * COMPREHENSIVE KEY ISSUE CHECKER
   * Checks all 4 issue types and updates key states accordingly
   * This method can be called by cron OR manually
   *
   * ISSUE 1: Key in box but unit occupied (guest already there, not checkin/checkout day)
   * ISSUE 2: Key missing from box but unit vacant (no guest, no checkin/checkout)
   * ISSUE 3: Key missing from box, guest arriving, after checkin time (16:00)
   * ISSUE 4: Key missing from box, checkout left, 5+ hours after checkout time
   */
  async checkAllKeyIssues(
    specificKeyId?: number,
    specificInternalName?: string,
  ): Promise<{
    totalKeysChecked: number;
    issuesFound: number;
    issuesResolved: number;
    details: any[];
  }> {
    const now = moment().tz('America/New_York');
    const today = now.format('YYYY-MM-DD');
    const currentHour = now.hour();

    console.log(
      `[KEY ISSUE CHECK] Starting comprehensive check at ${now.format('YYYY-MM-DD HH:mm:ss')}`,
    );

    const results = {
      totalKeysChecked: 0,
      issuesFound: 0,
      issuesResolved: 0,
      details: [],
    };

    try {
      // Get all key mappings (or specific one if provided)
      const query = specificInternalName
        ? { internal_name: specificInternalName }
        : {};

      const keyMappings = await this.keycafeMappingModal.find(query).lean();

      // Get all bins from KeyCafe to check current status
      const bins = await this.httpService.axiosRef.get(
        `${process.env.KEYCAFE_BASE_URL}/bin`,
        {
          headers: {
            Authorization: this.getBasicAuthHeader(),
            Accept: 'application/json',
          },
        },
      );
      const allBins = bins.data || [];

      for (const mapping of keyMappings) {
        const keyId = parseInt(mapping.keycafe_key_id);
        const internalName = mapping.internal_name;

        // Skip if specificKeyId is provided and doesn't match
        if (specificKeyId && keyId !== specificKeyId) {
          continue;
        }

        results.totalKeysChecked++;

        // Check if key is currently in a box
        const keyInBox = allBins.find((bin: any) => bin.key?.id == keyId);
        const isInBox = !!keyInBox;
        const currentBoxName = keyInBox ? keyInBox.box?.name : null;

        // Get building and city info
        const unitInfo = await this.dataSource.query(
          `SELECT aa.building, ma.city, ma.multi_building as building_name, ma.checkin_time, ma.checkout_time
           FROM apartment_attributes aa
           INNER JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
           WHERE aa.internal_name = ?`,
          [internalName],
        );

        if (!unitInfo || unitInfo.length === 0) continue;

        const building = unitInfo[0].building_name || unitInfo[0].building;
        const city = unitInfo[0].city;
        const checkinTime = unitInfo[0].checkin_time || '16:00:00';
        const checkoutTime = unitInfo[0].checkout_time || '11:00:00';
        const checkinHour = parseInt(checkinTime.split(':')[0]);

        // Find which box this key should be in (based on building)
        const buildingBoxMapping = await this.buildingBoxMappingModel
          .findOne({
            building_name: building,
          })
          .lean();
        const expectedBoxName = buildingBoxMapping
          ? buildingBoxMapping.box_name
          : null;

        // Get current reservation for this unit
        const currentReservation = await this.dataSource.query(
          `SELECT reservation_id, date_from, date_to, name, sur_name
           FROM reservations
           WHERE property_id = ? 
             AND reservation_status = 'active'
             AND date_from <= ?
             AND date_to > ?
           LIMIT 1`,
          [internalName, today, today],
        );

        // Get check-in reservation for today
        const checkinToday = await this.dataSource.query(
          `SELECT reservation_id, date_from, date_to, name, sur_name
           FROM reservations
           WHERE property_id = ? 
             AND reservation_status = 'active'
             AND date_from = ?
           LIMIT 1`,
          [internalName, today],
        );

        // Get checkout reservation for today
        const checkoutToday = await this.dataSource.query(
          `SELECT reservation_id, date_from, date_to, name, sur_name
           FROM reservations
           WHERE property_id = ? 
             AND reservation_status = 'active'
             AND date_to = ?
           LIMIT 1`,
          [internalName, today],
        );

        let issueCode: string | null = null;
        let issueReason: string | null = null;
        let relatedReservationId: string | null = null;

        // ISSUE 1: Key in box but guest already occupying unit (not checkin/checkout day)
        if (isInBox && currentReservation && currentReservation.length > 0) {
          const res = currentReservation[0];
          const isCheckinDay = res.date_from === today;
          const isCheckoutDay = res.date_to === today;

          if (!isCheckinDay && !isCheckoutDay) {
            issueCode = 'ISSUE_1';
            issueReason = `Key is in box but guest ${res.name} ${res.sur_name} is occupying unit (checkout ${res.date_to}). Guest should have the key.`;
            relatedReservationId = res.reservation_id;
            results.issuesFound++;

            // Send alert
            await this.createOrUpdateAlert(
              'GUEST_KEY_IN_BOX',
              res.reservation_id,
              `🚨 ISSUE 1: ${internalName} - Key #${keyId} in box but guest already there (res ID: ${res.reservation_id})`,
              internalName,
              keyId,
              city,
              building,
            );
          }
        }

        // ISSUE 2: Key missing from box but unit vacant (no guest, no checkin/checkout today)
        if (
          !isInBox &&
          (!currentReservation || currentReservation.length === 0) &&
          (!checkinToday || checkinToday.length === 0) &&
          (!checkoutToday || checkoutToday.length === 0)
        ) {
          issueCode = 'ISSUE_2';
          issueReason = `Key missing from box but unit is vacant. Key should be in box for next guest.`;
          results.issuesFound++;

          // Send alert
          await this.createOrUpdateAlert(
            'VACANT_UNIT_NO_KEY',
            null,
            `🚨 ISSUE 2: ${internalName} - Key #${keyId} missing from box but unit is vacant`,
            internalName,
            keyId,
            city,
            building,
          );
        }

        // ISSUE 3: Key missing, guest arriving today, after checkin time
        if (
          !isInBox &&
          checkinToday &&
          checkinToday.length > 0 &&
          currentHour >= checkinHour
        ) {
          const res = checkinToday[0];
          issueCode = 'ISSUE_3';
          issueReason = `Key missing from box. Guest ${res.name} ${res.sur_name} arriving today after ${checkinHour}:00. Guest needs key.`;
          relatedReservationId = res.reservation_id;
          results.issuesFound++;

          // Send alert
          await this.createOrUpdateAlert(
            'CHECKIN_KEY_MISSING',
            res.reservation_id,
            `🚨 ISSUE 3: ${internalName} - Key #${keyId} missing for arriving guest (res ID: ${res.reservation_id})`,
            internalName,
            keyId,
            city,
            building,
          );
        }

        // ISSUE 4: Key missing, checkout happened, 5+ hours after checkout time
        if (!isInBox && checkoutToday && checkoutToday.length > 0) {
          const checkoutMoment = moment
            .tz(`${today} ${checkoutTime}`, 'America/New_York')
            .add(5, 'hours');
          if (now.isAfter(checkoutMoment)) {
            const res = checkoutToday[0];
            issueCode = 'ISSUE_4';
            issueReason = `Key missing from box 5+ hours after checkout time (${checkoutTime}). Guest ${res.name} ${res.sur_name} should have returned key (res ID: ${res.reservation_id})`;
            relatedReservationId = res.reservation_id;
            results.issuesFound++;

            // Send alert
            await this.createOrUpdateAlert(
              'CHECKOUT_MISSED',
              res.reservation_id,
              `🚨 ISSUE 4: ${internalName} - Key #${keyId} not returned 5+ hours after checkout (res ID: ${res.reservation_id})`,
              internalName,
              keyId,
              city,
              building,
            );
          }
        }

        // Update or create key tag document with issue information
        const updateData: any = {
          issue_code: issueCode,
          issue_reason: issueReason,
          issue_detected_at: issueCode
            ? (await this.keyTagModel.findOne({ key_id: keyId })?.lean())
                ?.issue_detected_at || new Date()
            : null,
          last_checked_at: new Date(),
          reservation_id: relatedReservationId,
          is_in_box: isInBox,
          current_box_name: currentBoxName,
          expected_box_name: expectedBoxName,
        };

        // If issue was resolved (was an issue before, now it's not)
        const existingTag = await this.keyTagModel
          .findOne({ key_id: keyId })
          .lean();
        if (existingTag && existingTag.issue_code && !issueCode) {
          results.issuesResolved++;
          console.log(
            `✅ Issue resolved for ${internalName} (Key #${keyId}): ${existingTag.issue_code}`,
          );
        }

        // Upsert key tag with issue information
        await this.keyTagModel.findOneAndUpdate(
          { key_id: keyId },
          {
            $set: updateData,
            $setOnInsert: {
              internal_name: internalName,
              tags: [],
              building: building,
              city: city,
            },
          },
          { upsert: true, new: true },
        );

        results.details.push({
          key_id: keyId,
          internal_name: internalName,
          is_in_box: isInBox,
          issue_code: issueCode,
          issue_reason: issueReason,
          reservation_id: relatedReservationId,
        });

        if (issueCode) {
          console.log(
            `⚠️  ${issueCode} detected for ${internalName} (Key #${keyId}): ${issueReason}`,
          );
        }
      }

      console.log(
        `[KEY ISSUE CHECK] Completed. Checked: ${results.totalKeysChecked}, Found: ${results.issuesFound}, Resolved: ${results.issuesResolved}`,
      );

      return results;
    } catch (error) {
      console.error(
        '[KEY ISSUE CHECK] Error during comprehensive check:',
        error,
      );
      throw error;
    }
  }

  /**
   * Check cleaner keys to ensure they are in boxes during required hours
   * ISSUE_CLEANER_1: Cleaner key missing from box during required hours (6 PM - 11 PM)
   * ISSUE_CLEANER_2: Cleaner key checked out but no cleaning task scheduled
   * ISSUE_CLEANER_3: Cleaner key not returned after cleaning window
   */
  async checkCleanerKeys(): Promise<{
    totalCleanerKeysChecked: number;
    issuesFound: number;
    issuesResolved: number;
    details: any[];
  }> {
    const now = moment().tz('America/New_York');
    const currentHour = now.hour();

    console.log(
      `[CLEANER KEY CHECK] Starting check at ${now.format('YYYY-MM-DD HH:mm:ss')}, hour: ${currentHour}`,
    );

    const results = {
      totalCleanerKeysChecked: 0,
      issuesFound: 0,
      issuesResolved: 0,
      details: [],
    };

    try {
      // Get all keys tagged as "cleaner"
      const cleanerKeys = await this.keyTagModel
        .find({
          tags: 'cleaner',
        })
        .lean();

      if (cleanerKeys.length === 0) {
        console.log(
          '[CLEANER KEY CHECK] No cleaner keys found with "cleaner" tag',
        );
        return results;
      }

      console.log(
        `[CLEANER KEY CHECK] Found ${cleanerKeys.length} cleaner keys to check`,
      );

      // Get all bins from KeyCafe to check current status
      const bins = await this.httpService.axiosRef.get(
        `${process.env.KEYCAFE_BASE_URL}/bin`,
        {
          headers: {
            Authorization: this.getBasicAuthHeader(),
            Accept: 'application/json',
          },
        },
      );
      const allBins = bins.data || [];

      for (const cleanerKey of cleanerKeys) {
        results.totalCleanerKeysChecked++;

        const keyId = cleanerKey.key_id;
        const internalName = cleanerKey.internal_name;
        const building = cleanerKey.building;

        // Check if key is currently in a box
        const keyInBox = allBins.find((bin: any) => bin.key?.id == keyId);
        const isInBox = !!keyInBox;
        const currentBoxName = keyInBox ? keyInBox.box?.name : null;

        // Find which box this key should be in (based on building)
        let expectedBoxName = cleanerKey.expected_box_name;
        if (!expectedBoxName && building) {
          const buildingBoxMapping = await this.buildingBoxMappingModel
            .findOne({
              building_name: building,
            })
            .lean();
          expectedBoxName = buildingBoxMapping
            ? buildingBoxMapping.box_name
            : null;
        }

        // Check if key should be in box (between 6 PM and 11 PM)
        const shouldBeInBox = currentHour >= 18 && currentHour <= 23;

        let issueDetected = false;
        let issueCode = null;
        let issueReason = null;

        if (shouldBeInBox && !isInBox) {
          // ISSUE_CLEANER_1: Cleaner key not in box during required hours
          issueDetected = true;
          issueCode = 'ISSUE_CLEANER_1';
          issueReason = `Cleaner key "${internalName}" should be in box after 6 PM (current time: ${now.format('HH:mm')})`;

          results.issuesFound++;
          results.details.push({
            key_id: keyId,
            internal_name: internalName,
            building: building,
            issue_code: issueCode,
            issue_reason: issueReason,
            current_hour: currentHour,
          });

          console.log(
            `[CLEANER KEY CHECK] ISSUE_CLEANER_1 detected for key ${internalName} (${keyId})`,
          );
        } else if (
          cleanerKey.issue_code?.startsWith('ISSUE_CLEANER_') &&
          (isInBox || !shouldBeInBox)
        ) {
          // Issue resolved: key is back in box OR it's not required hours anymore
          issueDetected = false;
          issueCode = null;
          issueReason = null;
          results.issuesResolved++;

          console.log(
            `[CLEANER KEY CHECK] Issue resolved for key ${internalName} (${keyId})`,
          );
        }

        // Update or create key tag entry with issue status
        const updateData = {
          issue_code: issueCode,
          issue_reason: issueReason,
          issue_detected_at: issueDetected ? new Date() : null,
          last_checked_at: new Date(),
          is_in_box: isInBox,
          current_box_name: currentBoxName,
          expected_box_name: expectedBoxName,
        };

        // Only update issue_detected_at if this is a NEW issue
        if (issueDetected && cleanerKey.issue_code !== issueCode) {
          updateData.issue_detected_at = new Date();
        } else if (!issueDetected) {
          updateData.issue_detected_at = null;
        } else {
          // Keep existing issue_detected_at
          delete updateData.issue_detected_at;
        }

        await this.keyTagModel.updateOne(
          { key_id: keyId },
          { $set: updateData },
        );
      }

      console.log(
        `[CLEANER KEY CHECK] Completed. Checked: ${results.totalCleanerKeysChecked}, Issues Found: ${results.issuesFound}, Resolved: ${results.issuesResolved}`,
      );

      return results;
    } catch (error) {
      console.error('[CLEANER KEY CHECK] Error during check:', error);
      throw error;
    }
  }

  /**
   * Cron job to check cleaner keys during required hours (6 PM - 11 PM)
   * Runs every hour between 18:00 and 23:59
   */
  @Cron('0 18-23 * * *') // Every hour from 6 PM to 11 PM
  async cronCheckCleanerKeys() {
    // Skip cron execution in development environment
    if (keys.environment === Environment.Development) {
      console.log('Skipping cronCheckCleanerKeys - Development environment');
      return;
    }

    console.log('Starting scheduled cleaner key check...');
    await this.checkCleanerKeys();
  }

  /**
   * Cron job to run comprehensive key issue check every hour
   */
  @Cron('0 * * * *') // Every hour
  // @Cron('* * * * * *') // Every hour
  async cronCheckAllKeyIssues() {
    // Skip cron execution in development environment
    if (keys.environment === Environment.Development) {
      console.log('Skipping cronCheckAllKeyIssues - Development environment');
      return;
    }

    console.log('Starting scheduled comprehensive key issue check...');
    await this.checkAllKeyIssues();
  }
}
