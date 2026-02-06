import { HttpService } from '@nestjs/axios';
import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { lastValueFrom } from 'rxjs';
import * as Buffer from 'buffer';
import { InjectModel } from '@nestjs/mongoose';
import {
  KeycafeEvent,
  KeycafeEventDocument,
} from './schema/keycafe-event.schema';
import { Model } from 'mongoose';
import { KeycafeAutomationService } from './zendesk-keycafe-automation.service';
import { BinNote, BinNoteDocument } from './schema/keycafe-bin-notes.schema';
import {
  KeyMapping,
  KeyMappingDocument,
} from '../zendesk-apartment-view/schema/internal_key_mapping.schema';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as moment from 'moment-timezone';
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
  CreateKeyTagDto,
  UpdateKeyTagDto,
  BulkUpdateTagsDto,
} from './dto/key-tag.dto';

@Injectable()
export class ZendeskKeycafeService {
  private readonly BASE_URL = process.env.KEYCAFE_BASE_URL;
  private readonly EMAIL = process.env.KEYCAFE_EMAIL;
  private readonly TOKEN = process.env.KEYCAFE_TOKEN;

  constructor(
    private readonly httpService: HttpService,
    @InjectModel(KeycafeEvent.name, 'zendesk')
    private keycafeEventModel: Model<KeycafeEventDocument>,
    @Inject(forwardRef(() => KeycafeAutomationService))
    private readonly keycafeAutomationService: KeycafeAutomationService,
    @InjectModel(BinNote.name, 'zendesk')
    private binNoteModel: Model<BinNoteDocument>,
    @InjectModel(KeycafeAlertLog.name, 'zendesk')
    private keycafeAlertLogModel: Model<KeycafeAlertLogDocument>,
    @InjectModel(KeycafeSuppressionRule.name, 'zendesk')
    private suppressionRuleModel: Model<KeycafeSuppressionRuleDocument>,
    @InjectModel(KeyMapping.name, 'zendesk')
    private keyMappingModel: Model<KeyMappingDocument>,
    @InjectModel(KeycafeKeyTag.name, 'zendesk')
    private keyTagModel: Model<KeycafeKeyTagDocument>,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  private get authHeader(): string {
    const encoded = Buffer.Buffer.from(
      `${this.EMAIL}/token:${this.TOKEN}`,
    ).toString('base64');
    return `Basic ${encoded}`;
  }

  private get headers() {
    return {
      Authorization: this.authHeader,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    };
  }

  // Keycafe pagination helper: follow Link header to fetch all pages (50 items per page)
  private async fetchAllKeycafePages(path: string): Promise<any[]> {
    const all: any[] = [];
    let url = `${this.BASE_URL}${path}`;
    while (url) {
      const res = await lastValueFrom(
        this.httpService.get(url, { headers: this.headers }),
      );
      const pageData = Array.isArray(res.data) ? res.data : [];
      all.push(...pageData);

      const link: string | undefined = (res.headers &&
        (res.headers['link'] || res.headers['Link'])) as any;
      if (!link) break;
      let nextUrl: string | null = null;
      for (const part of link.split(',')) {
        const m = part.trim().match(/<([^>]+)>;\s*rel="([^"]+)"/);
        if (m && m[2] === 'next') {
          nextUrl = m[1];
          break;
        }
      }
      if (!nextUrl) break;
      url = nextUrl;
    }
    return all;
  }
  async getAllBoxes() {
    try {
      const bins = await this.fetchAllKeycafePages('/bin');
      const allNotes = await this.binNoteModel.find().lean();
      const noteMap = new Map(allNotes.map((n) => [n.binId, n.note]));
      const result = [];

      for (const bin of bins) {
        const isFull = !!bin.key;
        const binLabel = `${bin.box?.label}-${bin.binNumber}`;
        const binName = `${bin.box?.name}`;
        const binSerial = bin.box?.serialNumber;

        let keyInBin: { keyId: number; label: string; time: string } | null =
          null;

        if (!isFull) {
          const events = await this.keycafeEventModel
            .find({ bin: binLabel, boxSerialNumber: binSerial })
            .sort({ dateCreated: -1 })
            .limit(50)
            .lean();

          // FIX: Find the most recent event
          let latestDropoff: {
            keyId: number;
            label: string;
            time: string;
          } | null = null;

          for (const event of events) {
            if (!event.keyId) continue;

            if (
              !latestDropoff ||
              new Date(event.dateCreated).getTime() >
                new Date(latestDropoff.time).getTime()
            ) {
              latestDropoff = {
                keyId: event.keyId,
                label: event.keyName || '',
                time: event.dateCreated,
              };
            }
          }

          if (latestDropoff) {
            keyInBin = {
              keyId: latestDropoff.keyId,
              label: latestDropoff.label,
              time: latestDropoff.time,
            };
          }
        }
        result.push({
          binId: bin.id,
          binNumber: bin.binNumber,
          binLabel,
          binName,
          binSerial,
          status: isFull ? 'FULL' : 'EMPTY',
          note: noteMap.get(bin.id.toString()) ?? '',
          ...(isFull
            ? {
                currentKey: {
                  label: bin.key?.name || bin.key?.description || '',
                  keyId: bin.key?.id,
                },
              }
            : keyInBin
              ? {
                  lastKey: {
                    label: keyInBin.label,
                    timestamp: keyInBin.time,
                    keyId: keyInBin.keyId,
                  },
                }
              : {}),
        });
      }

      return result;
    } catch (error) {
      this.handleError('fetch bins', error);
    }
  }

  async accessBox(binId: string, keyId: number) {
    try {
      const payload = {
        key: { id: keyId },
        name: 'Guest Pickup2',
      };
      const res = await lastValueFrom(
        this.httpService.post(`${this.BASE_URL}/access`, payload, {
          headers: this.headers,
        }),
      );
      return res.data;
    } catch (error) {
      this.handleError(`open box ${binId}`, error);
    }
  }

  async releaseBox(binId: string) {
    try {
      const payload = { bin: { id: binId } };
      const res = await lastValueFrom(
        this.httpService.post(`${this.BASE_URL}/release`, payload, {
          headers: this.headers,
        }),
      );
      return res.data;
    } catch (error) {
      this.handleError(`release box ${binId}`, error);
    }
  }

  async getAllReleases(binId: string) {
    try {
      const res = await lastValueFrom(
        this.httpService.get(`${this.BASE_URL}/release?bin=${+binId}`, {
          headers: this.headers,
        }),
      );
      return res.data;
    } catch (error) {
      this.handleError(`get releases for bin ${binId}`, error);
    }
  }

  private handleError(context: string, error: any): never {
    console.error(
      `Failed to ${context}:`,
      error.response?.data || error.message,
    );
    throw new InternalServerErrorException(`Failed to ${context}`);
  }

  async getEventForKey(keyId: number) {
    try {
      const res = await lastValueFrom(
        this.httpService.get(
          `${this.BASE_URL}/event?key=${keyId}&limit=50&sort=-dateCreated`,
          { headers: this.headers },
        ),
      );
      return (res.data || [])
        .filter((e) => ['DROPOFF', 'PICKUP'].includes(e.type))
        .map((e) => ({
          key: e.key?.name || e.key?.serialNumber || 'Unnamed Key',
          bin:
            e.bin && e.location?.name
              ? `${e.bin} (${e.location.name})`
              : e.bin || '—',
          eventType: e.type,
          time: e.dateCreated,
        }))
        .slice(0, 5);
    } catch (error) {
      this.handleError(`get events for key ${keyId}`, error);
    }
  }

  async getKeyDetails(keyId: string) {
    try {
      // Fetch event history (dropoffs and pickups)
      const events = await this.getEventForKey(+keyId);

      // Check all bins for the current bin of this key
      const allBins = await this.fetchAllKeycafePages('/bin');
      const currentBin = allBins.find((bin: any) => bin.key?.id == keyId);

      const lastDropoff = events.find((e) => e.eventType === 'DROPOFF');
      const lastPickup = events.find((e) => e.eventType === 'PICKUP');

      return {
        keyId,
        currentBin: currentBin
          ? {
              binId: currentBin.id,
              binNumber: currentBin.binNumber,
              binLabel: `${currentBin.box?.label}-${currentBin.binNumber}`,
            }
          : null,
        lastSeenInBin: lastDropoff?.bin || null,
        lastPickedUpAt: lastPickup?.time || null,
        lastDropOffAt: lastDropoff?.time || null,
        events,
      };
    } catch (error) {
      this.handleError(`get details for key ${keyId}`, error);
    }
  }

  async saveEvent(payload) {
    const event = new this.keycafeEventModel({
      bin: payload.bin,
      type: payload.type,
      dateCreated: payload.dateCreated,
      boxSerialNumber: payload.box,
      keyId: payload.key?.id,
      keyName: payload.key?.name,
      keyDescription: payload.key?.description,
      keySerialNumber: payload.key?.serialNumber,

      userId: payload.user?.id,
      userName:
        `${payload.user?.firstName || ''} ${payload.user?.lastName || ''}`.trim(),
      userEmail: payload.user?.email,
      userOrganization: payload.user?.organization,
      rawPayload: payload,
    });

    await event.save();

    // Also save to reservation logs if we can find the reservation
    // This makes it easier for AI to query reservation information
    try {
      if (event.type === 'PICKUP' || event.type === 'DROPOFF') {
        const keyMapping = await this.keyMappingModel
          .findOne({
            keycafe_key_id: event.keyId.toString(),
          })
          .lean();

        if (keyMapping) {
          const internal_name = keyMapping.internal_name;
          // Use moment with America/New_York timezone
          const eventMoment = moment.tz(event.dateCreated, 'America/New_York');

          // Find active reservation for this unit around this date
          // Query reservation with check-in/check-out hours to apply proper buffer
          const reservation = await this.dataSource.query(
            `SELECT 
              r.reservation_id,
              ma.checkin_time,
              ma.checkout_time,
              r.date_from,
              r.date_to
             FROM reservations r
             INNER JOIN apartment_attributes aa ON r.property_id = aa.internal_name
             INNER JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
             WHERE r.property_id = ? 
             AND r.reservation_status = 'active'
             LIMIT 1`,
            [internal_name],
          );

          if (reservation && reservation.length > 0) {
            const res = reservation[0];

            // Extract check-in and check-out hours (fallback to defaults: 16 and 11)
            const checkinHour = res.checkin_time
              ? Number(res.checkin_time.toString().split(':')[0])
              : 16;
            const checkoutHour = res.checkout_time
              ? Number(res.checkout_time.toString().split(':')[0])
              : 11;

            // Calculate time window with 6-hour buffer from check-in/check-out hours
            // Use exact date_from and date_to with hour offsets
            const dateFrom = moment.tz(
              `${res.date_from} ${checkinHour - 6}:00:00`,
              'YYYY-MM-DD HH:mm:ss',
              'America/New_York',
            );

            const dateTo = moment.tz(
              `${res.date_to} ${checkoutHour + 6}:00:00`,
              'YYYY-MM-DD HH:mm:ss',
              'America/New_York',
            );

            // Check if event falls within the reservation time window
            const isWithinWindow =
              eventMoment.isSameOrAfter(dateFrom) &&
              eventMoment.isSameOrBefore(dateTo);

            if (!isWithinWindow) {
              // Event is outside the reservation window, skip logging
              return;
            }

            // Event is within window, write to logs table
            await this.dataSource.query(
              `INSERT INTO logs (key_type, \`key\`, log_type, data, date, created_at) 
               VALUES (?, ?, ?, ?, ?, ?)`,
              [
                'reservation',
                res.reservation_id,
                `keycafe_${event.type.toLowerCase()}`,
                JSON.stringify({
                  type: event.type,
                  bin: event.bin,
                  boxSerialNumber: event.boxSerialNumber,
                  keyId: event.keyId,
                  keyName: event.keyName,
                  userName: event.userName,
                  userEmail: event.userEmail,
                  dateCreated: event.dateCreated,
                  internal_name: internal_name,
                  checkin_hour: checkinHour,
                  checkout_hour: checkoutHour,
                }),
                eventMoment.format('YYYY-MM-DD HH:mm:ss'),
                moment().tz('America/New_York').format('YYYY-MM-DD HH:mm:ss'),
              ],
            );
          }
        }
      }
    } catch (error) {
      // Don't fail the main event saving if logs writing fails
      console.error('Failed to write Key Cafe event to logs table:', error);
    }

    await this.keycafeAutomationService.handleKeycafeEvent(event);
  }

  async getEventsGroupedByBin(binLabel: string, boxSerialNumber: string) {
    try {
      const events = await this.keycafeEventModel
        .find({ bin: binLabel, boxSerialNumber })
        .sort({ dateCreated: -1 })
        .limit(50)
        .lean();
      return {
        bin: binLabel,
        totalEvents: events.length,
        events: events
          .filter((eve) => eve.type === 'DROPOFF' || eve.type === 'PICKUP')
          .map((e) => ({
            key: e.keyName,
            bin: e.bin || '—',
            boxSerialNumber: e.boxSerialNumber,
            keyId: e.keyId,
            eventType: e.type,
            time: e.dateCreated,
          })),
      };
    } catch (error) {
      this.handleError(`get events for bin ${binLabel}`, error);
    }
  }

  async assignKeyToBox(binId: string, dto: { keyId: string }) {
    try {
      const payload = {
        key: { serialNumber: dto.keyId },
      };
      const res = await lastValueFrom(
        this.httpService.put(`${this.BASE_URL}/bin/${binId}`, payload, {
          headers: this.headers,
        }),
      );
      return res.data;
    } catch (error) {
      this.handleError(`assign key to bin ${binId}`, error);
    }
  }

  async removeKeyFromBox(binId: string, dto: { keyId: string }) {
    try {
      const payload = {
        key: { serialNumber: dto.keyId },
      };
      const res = await lastValueFrom(
        this.httpService.put(`${this.BASE_URL}/bin/${binId}/remove`, payload, {
          headers: this.headers,
        }),
      );
      return res.data;
    } catch (error) {
      this.handleError(`remove key from bin ${binId}`, error);
    }
  }

  async updateNote(binId: string, note: string) {
    const updated = await this.binNoteModel.findOneAndUpdate(
      { binId },
      { $set: { note } },
      { new: true, upsert: true },
    );
    return { binId: updated.binId, note: updated.note };
  }

  /**
   * Get Key Cafe logs for a listing by internal name
   * Returns all pickup/dropoff events for this property
   */
  async getLogsByInternalName(internal_name: string) {
    // First, find the Key Cafe key ID for this internal name
    const keyMapping = await this.keyMappingModel
      .findOne({ internal_name })
      .lean();

    if (!keyMapping) {
      return {
        internal_name,
        keyId: null,
        total: 0,
        events: [],
        message: 'No Key Cafe key mapping found for this internal name',
      };
    }

    // Get all events for this key
    const events = await this.keycafeEventModel
      .find({
        keyId: parseInt(keyMapping.keycafe_key_id),
        type: { $in: ['PICKUP', 'DROPOFF'] },
      })
      .sort({ dateCreated: -1 })
      .lean();

    return {
      internal_name,
      keyId: keyMapping.keycafe_key_id,
      keyName: keyMapping.keycafe_key,
      total: events.length,
      events: events.map((e) => ({
        type: e.type,
        dateCreated: e.dateCreated,
        bin: e.bin,
        boxSerialNumber: e.boxSerialNumber,
        keyId: e.keyId,
        keyName: e.keyName,
        userId: e.userId,
        userName: e.userName,
        userEmail: e.userEmail,
        userOrganization: e.userOrganization,
      })),
    };
  }

  /**
   * Get Key Cafe logs for a reservation
   * Returns events for the unit within the reservation time window
   */
  async getLogsByReservation(reservation_id: string) {
    // Get reservation details with multiunit check-in/check-out hours
    const reservation = await this.dataSource.query(
      `SELECT 
        r.reservation_id, 
        r.property_id as internal_name,
        r.date_from, 
        r.date_to,
        r.key_cafe_dropped,
        r.key_cafe_retrieved,
        r.key_cafe_awaiting_guest,
        ma.checkin_time,
        ma.checkout_time
      FROM reservations r 
      INNER JOIN apartment_attributes aa ON r.property_id = aa.internal_name
      INNER JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
      WHERE r.reservation_id = ?`,
      [reservation_id],
    );

    if (!reservation || reservation.length === 0) {
      throw new NotFoundException(`Reservation ${reservation_id} not found`);
    }

    const res = reservation[0];
    const internal_name = res.internal_name;

    // Extract check-in and check-out hours (fallback to defaults)
    const checkinHour = res.checkin_time
      ? Number(res.checkin_time.toString().split(':')[0])
      : 16; // Default 4 PM
    const checkoutHour = res.checkout_time
      ? Number(res.checkout_time.toString().split(':')[0])
      : 11; // Default 11 AM

    // Get key mapping
    const keyMapping = await this.keyMappingModel
      .findOne({ internal_name })
      .lean();

    if (!keyMapping) {
      return {
        reservation_id,
        internal_name,
        date_from: res.date_from,
        date_to: res.date_to,
        keyId: null,
        total: 0,
        events: [],
        key_states: {
          dropped: !!res.key_cafe_dropped,
          retrieved: !!res.key_cafe_retrieved,
          awaiting_guest: !!res.key_cafe_awaiting_guest,
        },
        message: 'No Key Cafe key mapping found for this unit',
      };
    }

    // Calculate time window using actual check-in/check-out hours with 6-hour buffer
    // This captures staff prep and late activities while avoiding overlap with adjacent reservations
    // Use exact date_from and date_to from reservation with hour offsets
    const dateFrom = moment.tz(
      `${res.date_from} ${checkinHour - 6}:00:00`,
      'YYYY-MM-DD HH:mm:ss',
      'America/New_York',
    );

    const dateTo = moment.tz(
      `${res.date_to} ${checkoutHour + 6}:00:00`,
      'YYYY-MM-DD HH:mm:ss',
      'America/New_York',
    );

    // Get events within the time window
    const events = await this.keycafeEventModel
      .find({
        keyId: parseInt(keyMapping.keycafe_key_id),
        type: { $in: ['PICKUP', 'DROPOFF'] },
        dateCreated: {
          $gte: dateFrom.toISOString(),
          $lte: dateTo.toISOString(),
        },
      })
      .sort({ dateCreated: -1 })
      .lean();

    return {
      reservation_id,
      internal_name,
      date_from: res.date_from,
      date_to: res.date_to,
      checkin_hour: checkinHour,
      checkout_hour: checkoutHour,
      time_window: {
        start: dateFrom.format('YYYY-MM-DD HH:mm:ss'),
        end: dateTo.format('YYYY-MM-DD HH:mm:ss'),
        description: `${dateFrom.format('HH:mm')} on ${res.date_from} to ${dateTo.format('HH:mm')} on ${res.date_to}`,
      },
      keyId: keyMapping.keycafe_key_id,
      keyName: keyMapping.keycafe_key,
      total: events.length,
      key_states: {
        dropped: !!res.key_cafe_dropped,
        retrieved: !!res.key_cafe_retrieved,
        awaiting_guest: !!res.key_cafe_awaiting_guest,
      },
      events: events.map((e) => ({
        type: e.type,
        dateCreated: e.dateCreated,
        bin: e.bin,
        boxSerialNumber: e.boxSerialNumber,
        keyId: e.keyId,
        keyName: e.keyName,
        userId: e.userId,
        userName: e.userName,
        userEmail: e.userEmail,
        userOrganization: e.userOrganization,
      })),
    };
  }

  /**
   * Get all KeyCafe alerts with server-side pagination and filtering
   */
  async getAlerts(options: {
    page: number;
    limit: number;
    type?: 'CHECKOUT_MISSED' | 'CHECKIN_KEY_MISSING' | 'VACANT_UNIT_NO_KEY';
    status?: 'active' | 'resolved' | 'suppressed';
    search?: string;
    keyId?: number;
    internalName?: string;
    reservationId?: string;
  }) {
    const {
      page,
      limit,
      type,
      status,
      search,
      keyId,
      internalName,
      reservationId,
    } = options;

    const query: any = {};

    // Type filter
    if (type) {
      query.type = type;
    }

    // Status filter
    if (status) {
      query.status = status;
    }

    // Key ID filter
    if (keyId) {
      query.key_id = keyId;
    }

    // Internal name filter
    if (internalName) {
      query.internal_name = internalName;
    }

    // Reservation ID filter
    if (reservationId) {
      query.reservation_id = reservationId;
    }

    // Search filter (searches across multiple fields)
    if (search && search.trim()) {
      const searchRegex = new RegExp(search.trim(), 'i');
      query.$or = [
        { message: searchRegex },
        { internal_name: searchRegex },
        { building: searchRegex },
        { city: searchRegex },
        { reservation_id: searchRegex },
      ];
    }

    // Get total count for pagination
    const total = await this.keycafeAlertLogModel.countDocuments(query);

    // Calculate pagination
    const skip = (page - 1) * limit;
    const totalPages = Math.ceil(total / limit);

    // Fetch alerts
    const alerts = await this.keycafeAlertLogModel
      .find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    return {
      alerts,
      pagination: {
        total,
        page,
        limit,
        totalPages,
      },
    };
  }

  /**
   * Get unique filter options for alerts
   */
  async getAlertFilterOptions() {
    // Get unique key IDs
    const keyIds = await this.keycafeAlertLogModel.distinct('key_id');
    const sortedKeyIds = keyIds.sort((a, b) => a - b);

    // Get unique internal names (properties)
    const properties =
      await this.keycafeAlertLogModel.distinct('internal_name');
    const sortedProperties = properties.sort();

    // Get unique reservation IDs (excluding null/undefined)
    const reservationIds = await this.keycafeAlertLogModel.distinct(
      'reservation_id',
      { reservation_id: { $ne: null, $exists: true } },
    );
    const sortedReservationIds = reservationIds.sort();

    return {
      keyIds: sortedKeyIds,
      properties: sortedProperties,
      reservationIds: sortedReservationIds,
    };
  }

  /**
   * Update alert status (resolve, suppress, reactivate)
   */
  async updateAlertStatus(
    alertId: string,
    status: 'active' | 'resolved' | 'suppressed',
    resolvedBy?: string,
    notes?: string,
  ) {
    const updateData: any = {
      status,
      resolved_at: status !== 'active' ? new Date() : undefined,
    };

    if (resolvedBy) updateData.resolved_by = resolvedBy;
    if (notes) updateData.notes = notes;

    const alert = await this.keycafeAlertLogModel
      .findByIdAndUpdate(alertId, updateData, { new: true })
      .lean();

    if (!alert) {
      throw new NotFoundException(`Alert with ID ${alertId} not found`);
    }

    return alert;
  }

  /**
   * Check if an alert should be suppressed based on active rules
   */
  async isAlertSuppressed(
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
        { expires_at: { $exists: false } }, // No expiration
        { expires_at: null }, // No expiration
        { expires_at: { $gt: now } }, // Not expired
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
   * Create a suppression rule
   */
  async createSuppressionRule(data: {
    alert_type:
      | 'CHECKOUT_MISSED'
      | 'CHECKIN_KEY_MISSING'
      | 'VACANT_UNIT_NO_KEY';
    internal_name?: string;
    key_id?: number;
    building?: string;
    city?: string;
    reason: string;
    created_by: string;
    expires_at?: Date;
  }) {
    const rule = new this.suppressionRuleModel(data);
    return rule.save();
  }

  /**
   * Get all suppression rules
   */
  async getSuppressionRules(activeOnly = true) {
    const query = activeOnly ? { is_active: true } : {};
    return this.suppressionRuleModel.find(query).sort({ createdAt: -1 }).lean();
  }

  /**
   * Update suppression rule
   */
  async updateSuppressionRule(
    ruleId: string,
    updates: Partial<KeycafeSuppressionRule>,
  ) {
    return this.suppressionRuleModel
      .findByIdAndUpdate(ruleId, updates, { new: true })
      .lean();
  }

  /**
   * Delete/deactivate suppression rule
   */
  async deleteSuppressionRule(ruleId: string) {
    return this.suppressionRuleModel
      .findByIdAndUpdate(ruleId, { is_active: false }, { new: true })
      .lean();
  }

  /**
   * Toggle Slack notifications for alerts globally
   */
  async toggleSlackNotifications(enabled: boolean) {
    // Store in a settings document
    await this.keycafeAlertLogModel.db.collection('keycafe_settings').updateOne(
      { key: 'slack_notifications' },
      {
        $set: { key: 'slack_notifications', enabled, updated_at: new Date() },
      },
      { upsert: true },
    );
    return { slack_enabled: enabled };
  }

  /**
   * Check if Slack notifications are globally enabled
   */
  async isSlackEnabled(): Promise<boolean> {
    const setting = await this.keycafeAlertLogModel.db
      .collection('keycafe_settings')
      .findOne({ key: 'slack_notifications' });

    // Default to true if not set
    return setting?.enabled !== false;
  }

  // ===============================
  // KEY TAG MANAGEMENT METHODS
  // ===============================

  /**
   * Create or update tags for a key
   */
  async createOrUpdateKeyTags(
    dto: CreateKeyTagDto,
  ): Promise<KeycafeKeyTagDocument> {
    return this.keyTagModel.findOneAndUpdate(
      { key_id: dto.key_id },
      {
        $set: {
          internal_name: dto.internal_name,
          tags: dto.tags,
          building: dto.building,
          city: dto.city,
          notes: dto.notes,
        },
      },
      { upsert: true, new: true },
    );
  }

  /**
   * Update tags for an existing key
   */
  async updateKeyTags(
    keyId: number,
    dto: UpdateKeyTagDto,
  ): Promise<KeycafeKeyTagDocument> {
    const existingKey = await this.keyTagModel.findOne({ key_id: keyId });
    if (!existingKey) {
      throw new NotFoundException(`Key with ID ${keyId} not found`);
    }

    return this.keyTagModel.findOneAndUpdate(
      { key_id: keyId },
      {
        $set: {
          tags: dto.tags,
          building: dto.building,
          city: dto.city,
          notes: dto.notes,
          updated_by: dto.updated_by,
        },
      },
      { new: true },
    );
  }

  /**
   * Get tags for a specific key
   */
  async getKeyTags(keyId: number): Promise<KeycafeKeyTagDocument | null> {
    return this.keyTagModel.findOne({ key_id: keyId }).lean();
  }

  /**
   * Get all keys with their tags (with optional filtering)
   */
  async getAllKeyTags(options?: {
    building?: string;
    city?: string;
    tag?: string;
  }): Promise<KeycafeKeyTagDocument[]> {
    const query: any = {};

    if (options?.building) {
      query.building = options.building;
    }

    if (options?.city) {
      query.city = options.city;
    }

    if (options?.tag) {
      query.tags = options.tag;
    }

    return this.keyTagModel.find(query).sort({ internal_name: 1 }).lean();
  }

  /**
   * Get all unique tags in the system
   */
  async getAllAvailableTags(): Promise<string[]> {
    const tags = await this.keyTagModel.distinct('tags');
    return tags.sort();
  }

  /**
   * Bulk update tags for multiple keys
   */
  async bulkUpdateTags(dto: BulkUpdateTagsDto): Promise<{ updated: number }> {
    const updateOperations = dto.key_ids.map((keyId) => {
      const updateQuery: any = {};

      if (dto.tags_to_add && dto.tags_to_add.length > 0) {
        updateQuery.$addToSet = { tags: { $each: dto.tags_to_add } };
      }

      if (dto.tags_to_remove && dto.tags_to_remove.length > 0) {
        updateQuery.$pullAll = { tags: dto.tags_to_remove };
      }

      return this.keyTagModel.updateOne({ key_id: keyId }, updateQuery);
    });

    const results = await Promise.all(updateOperations);
    const updated = results.filter((r) => r.modifiedCount > 0).length;

    return { updated };
  }

  /**
   * Delete tags for a key
   */
  async deleteKeyTags(keyId: number): Promise<void> {
    await this.keyTagModel.deleteOne({ key_id: keyId });
  }

  /**
   * Check if a building has at least one key with a specific tag
   * Used for alert system (e.g., checking for cleaner keys)
   */
  async hasKeyWithTag(building: string, tag: string): Promise<boolean> {
    const count = await this.keyTagModel.countDocuments({
      building,
      tags: tag,
    });
    return count > 0;
  }

  /**
   * Check if a key has a specific tag (with fallback to name matching)
   * Hybrid approach: checks tags first, then falls back to name contains
   */
  async keyHasTag(
    keyId: number,
    internalName: string,
    tag: string,
  ): Promise<boolean> {
    // First, check if key has tags in database
    const keyTags = await this.keyTagModel.findOne({ key_id: keyId });

    if (keyTags && keyTags.tags.includes(tag)) {
      return true;
    }

    // Fallback: check if name contains the tag (case-insensitive)
    if (
      internalName &&
      internalName.toLowerCase().includes(tag.toLowerCase())
    ) {
      return true;
    }

    return false;
  }

  /**
   * Get all keys in a building that have a specific tag
   */
  async getKeysWithTag(
    building: string,
    tag: string,
  ): Promise<KeycafeKeyTagDocument[]> {
    return this.keyTagModel
      .find({
        building,
        tags: tag,
      })
      .lean();
  }

  /**
   * Get keys grouped by building with specific tag
   * Useful for dashboard views
   */
  async getKeysGroupedByBuilding(
    tag?: string,
  ): Promise<Record<string, KeycafeKeyTagDocument[]>> {
    const query: any = {};
    if (tag) {
      query.tags = tag;
    }

    const keys = await this.keyTagModel.find(query).lean();

    const grouped: Record<string, KeycafeKeyTagDocument[]> = {};
    keys.forEach((key) => {
      const building = key.building || 'Unknown';
      if (!grouped[building]) {
        grouped[building] = [];
      }
      grouped[building].push(key);
    });

    return grouped;
  }

  /**
   * Get all keys with issues (for issue filter)
   * Returns keys that have an issue_code set
   */
  async getKeysWithIssues(options?: {
    issueCode?: string;
    building?: string;
    city?: string;
    inBox?: boolean;
  }): Promise<any[]> {
    const query: any = {
      issue_code: { $ne: null, $exists: true },
    };

    if (options?.issueCode) {
      query.issue_code = options.issueCode;
    }

    if (options?.building) {
      query.building = options.building;
    }

    if (options?.city) {
      query.city = options.city;
    }

    if (options?.inBox !== undefined) {
      query.is_in_box = options.inBox;
    }

    const keysWithIssues = await this.keyTagModel
      .find(query)
      .sort({ issue_detected_at: -1 })
      .lean();

    // Enhance with current bin information
    const bins = await this.fetchAllKeycafePages('/bin');

    const enhancedKeys = keysWithIssues.map((key) => {
      const currentBin = bins.find((bin: any) => bin.key?.id == key.key_id);

      return {
        ...key,
        current_bin: currentBin
          ? {
              binId: currentBin.id,
              binNumber: currentBin.binNumber,
              binLabel: `${currentBin.box?.label}-${currentBin.binNumber}`,
              binName: currentBin.box?.name,
            }
          : null,
      };
    });

    return enhancedKeys;
  }

  /**
   * Get issue statistics
   * Returns counts by issue type
   */
  async getIssueStatistics(): Promise<{
    totalIssues: number;
    byIssueCode: Record<string, number>;
    byBuilding: Record<string, number>;
    byCity: Record<string, number>;
  }> {
    const keysWithIssues = await this.keyTagModel
      .find({ issue_code: { $ne: null, $exists: true } })
      .lean();

    const stats = {
      totalIssues: keysWithIssues.length,
      byIssueCode: {} as Record<string, number>,
      byBuilding: {} as Record<string, number>,
      byCity: {} as Record<string, number>,
    };

    keysWithIssues.forEach((key) => {
      // Count by issue code
      const code = key.issue_code || 'UNKNOWN';
      stats.byIssueCode[code] = (stats.byIssueCode[code] || 0) + 1;

      // Count by building
      const building = key.building || 'Unknown';
      stats.byBuilding[building] = (stats.byBuilding[building] || 0) + 1;

      // Count by city
      const city = key.city || 'Unknown';
      stats.byCity[city] = (stats.byCity[city] || 0) + 1;
    });

    return stats;
  }

  /**
   * Clear issue from a specific key (manual resolution)
   */
  async clearKeyIssue(keyId: number, resolvedBy?: string): Promise<void> {
    await this.keyTagModel.findOneAndUpdate(
      { key_id: keyId },
      {
        $set: {
          issue_code: null,
          issue_reason: null,
          issue_detected_at: null,
          last_checked_at: new Date(),
        },
      },
    );

    console.log(
      `Manually cleared issue for key #${keyId} by ${resolvedBy || 'unknown'}`,
    );
  }
}
