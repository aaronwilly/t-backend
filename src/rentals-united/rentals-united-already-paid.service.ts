import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { firstValueFrom } from 'rxjs';
import { parseStringPromise } from 'xml2js';
import { ApiKey, ApiKeyNames } from 'src/apikey/schemas/apikey.schema';
import { GuestyService } from 'src/pms/connectorServices/guesty.service';
import { Team } from 'src/team/schemas/team.schema';
import { User } from 'src/users/schemas/user.schema';

export interface AlreadyPaidUpdateResult {
  success: boolean;
  message: string;
  ruStatus?: string;
  shouldWaitForWebhook: boolean;
  error?: any;
}

@Injectable()
export class RentalsUnitedAlreadyPaidService {
  private readonly logger = new Logger(RentalsUnitedAlreadyPaidService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly httpService: HttpService,
    private readonly guestyService: GuestyService,
    @InjectModel(ApiKey.name, 'listings')
    private readonly apikeyModel: Model<ApiKey>,
    @InjectModel(Team.name, 'listings')
    private readonly teamModel: Model<Team>,
    @InjectModel(User.name, 'listings')
    private readonly userModel: Model<User>,
  ) {}

  /**
   * CENTRALIZED function to update already_paid through Rentals United
   *
   * CRITICAL: This is the ONLY way to update already_paid
   * - NEVER update already_paid directly in DB
   * - Always go through RU API first
   * - Let RU webhook update our DB
   * - Only fallback to direct DB update in exceptional cases
   */
  async updateAlreadyPaidThroughRU(
    reservationId: string,
    newAlreadyPaid: number,
    apiKeyId?: string,
    operationType: 'sync' | 'update' | 'payment_due_page' = 'update',
    source?: string,
    userEmail?: string,
  ): Promise<AlreadyPaidUpdateResult> {
    try {
      // Get reservation and API key info
      const res = await this.getReservationInfo(reservationId);
      if (!res) {
        const error = `Reservation ${reservationId} not found`;
        await this.logError(reservationId, operationType, error, {
          newAlreadyPaid,
          source,
        });
        return { success: false, message: error, shouldWaitForWebhook: false };
      }

      // Check if reservation is cancelled
      const isCancelled =
        res.reservation_status &&
        ['cancelled', 'Cancelled', 'canceled', 'Canceled'].includes(
          res.reservation_status,
        );

      // Check if date_to is in the past
      const isPastDateTo = res.date_to && new Date(res.date_to) < new Date();

      // For cancelled reservations OR past date_to: update DB directly, skip RU
      if (isCancelled || isPastDateTo) {
        const reason = isCancelled ? 'cancelled' : 'past date_to';
        this.logger.log(
          `Reservation ${reservationId} is ${reason} - updating DB directly and setting sync_with_ru = False`,
        );

        // Update already_paid AND set sync_with_ru = False
        await this.dataSource.query(
          `UPDATE reservations SET already_paid = ?, sync_with_ru = 0 WHERE reservation_id = ?`,
          [newAlreadyPaid, reservationId],
        );

        await this.logSuccess(reservationId, operationType, {
          old_already_paid: res.already_paid,
          new_already_paid: newAlreadyPaid,
          reason: `Direct DB update - ${reason}`,
          source,
          webhook_expected: false,
          sync_with_ru: false,
        });

        return {
          success: true,
          message: `Successfully updated already_paid directly in DB (${reason}) and set sync_with_ru = False`,
          ruStatus: `Skipped RU - ${reason}`,
          shouldWaitForWebhook: false,
        };
      }

      // Get API key - try direct ID first, then from team if user email provided
      let finalApiKeyId = apiKeyId;

      if (!finalApiKeyId && userEmail) {
        this.logger.log(
          `No direct API key found, attempting to get from team for user: ${userEmail}`,
        );
        finalApiKeyId = await this.getApiKeyIdFromTeam(userEmail);
      }

      const apiKey = await this.getApiKeyInfo(finalApiKeyId);
      if (!apiKey) {
        const error = finalApiKeyId
          ? `API key not found for ID: ${finalApiKeyId}`
          : `No API key available for reservation ${reservationId}. Please ensure reservation has api_key_id or provide userEmail for team lookup.`;
        await this.logError(reservationId, operationType, error, {
          newAlreadyPaid,
          source,
          userEmail,
          finalApiKeyId,
        });
        return { success: false, message: error, shouldWaitForWebhook: false };
      }

      // Build RU XML payload
      const xmlPayload = this.buildRUXmlPayload(res, newAlreadyPaid, apiKey);
      const url = 'https://rm.rentalsunited.com/api/Handler.ashx';
      const headers = {
        'Content-Type': 'application/xml',
        'Cache-control': 'no-cache',
      };

      this.logger.log(
        `Updating already_paid for reservation ${reservationId} via RU: ${res.already_paid} -> ${newAlreadyPaid}`,
      );
      this.logger.debug(
        'XML payload being sent to Rentals United:',
        xmlPayload,
      );

      // Call RU API
      const response = await firstValueFrom(
        this.httpService.post(url, xmlPayload, { headers }),
      );
      const parsed = await parseStringPromise(response.data);
      const ruStatus = parsed?.Push_ModifyStay_RS?.Status?.[0]?.['_'];

      // Handle RU response
      if (ruStatus === 'Success') {
        // SUCCESS: RU will send webhook to update our DB
        await this.logSuccess(reservationId, operationType, {
          old_already_paid: res.already_paid,
          new_already_paid: newAlreadyPaid,
          ru_status: ruStatus,
          source,
          webhook_expected: true,
        });

        return {
          success: true,
          message:
            'Successfully updated in RU - waiting for webhook to update DB',
          ruStatus,
          shouldWaitForWebhook: true,
        };
      } else {
        // FAILURE: Log error and alert
        await this.logError(
          reservationId,
          operationType,
          `RU API failed: ${ruStatus}`,
          {
            old_already_paid: res.already_paid,
            attempted_new_already_paid: newAlreadyPaid,
            ru_status: ruStatus,
            raw_response: parsed,
            source,
          },
        );

        return {
          success: false,
          message: `RU API failed: ${ruStatus}`,
          ruStatus,
          shouldWaitForWebhook: false,
        };
      }
    } catch (error) {
      // EXCEPTION: Log error and alert
      await this.logError(
        reservationId,
        operationType,
        `Exception during RU call: ${error.message}`,
        {
          newAlreadyPaid,
          source,
          error: error.message,
          stack: error.stack,
        },
      );

      return {
        success: false,
        message: `Exception: ${error.message}`,
        shouldWaitForWebhook: false,
        error,
      };
    }
  }

  /**
   * Get reservation information
   */
  private async getReservationInfo(reservationId: string) {
    const query = `
      SELECT reservation_id, already_paid, date_from, date_to, 
             number_of_guests, res_apa_id, multiunit_id, reservation_status
      FROM reservations 
      WHERE reservation_id = ?
    `;
    const results = await this.dataSource.query(query, [reservationId]);
    return results?.[0] || null;
  }

  /**
   * Get API key information using the same pattern as other services
   */
  private async getApiKeyInfo(apiKeyId: string) {
    if (!apiKeyId) return null;

    try {
      const apiKey = await this.apikeyModel.findById(apiKeyId);

      if (!apiKey || apiKey.name !== ApiKeyNames.RentalsUnited) {
        throw new Error(
          `Invalid or missing Rentals United API key for ID: ${apiKeyId}`,
        );
      }

      if (!apiKey.rentalsUnitedUsername || !apiKey.rentalsUnitedPassword) {
        throw new Error(
          `Incomplete Rentals United credentials for API key: ${apiKeyId}`,
        );
      }

      // Decrypt the password using the same pattern as in other services
      const decryptedPassword = await this.guestyService.getDecryptedToken(
        ApiKeyNames.RentalsUnited,
        apiKey.rentalsUnitedPassword,
      );

      return {
        username: apiKey.rentalsUnitedUsername,
        password: decryptedPassword,
      };
    } catch (error) {
      console.error('Error retrieving API key:', error);
      return null;
    }
  }

  /**
   * Build RU XML payload for ModifyStay - matches exact pattern from modification service
   */
  private buildRUXmlPayload(
    reservation: any,
    newAlreadyPaid: number,
    apiKey: any,
  ): string {
    // Validate required fields to prevent XML parsing errors
    if (
      !reservation.reservation_id ||
      !reservation.multiunit_id ||
      !reservation.date_from ||
      !reservation.date_to
    ) {
      throw new Error(
        `Missing required reservation data: ${JSON.stringify({
          reservation_id: reservation.reservation_id,
          multiunit_id: reservation.multiunit_id,
          date_from: reservation.date_from,
          date_to: reservation.date_to,
        })}`,
      );
    }

    if (!apiKey.username || !apiKey.password) {
      throw new Error('Missing API key credentials');
    }

    return `
      <Push_ModifyStay_RQ>
        <Authentication>
          <UserName>${apiKey.username}</UserName>
          <Password>${apiKey.password}</Password>
        </Authentication>
        <ReservationID>${reservation.reservation_id}</ReservationID>
        <Current>
          <PropertyID>${reservation.multiunit_id}</PropertyID>
          <DateFrom>${reservation.date_from}</DateFrom>
          <DateTo>${reservation.date_to}</DateTo>
          ${reservation.res_apa_id ? `<ResApaID>${reservation.res_apa_id}</ResApaID>` : ''}
        </Current>
        <Modify>
          <AlreadyPaid>${newAlreadyPaid}</AlreadyPaid>
        </Modify>
        <AllowOverbooking>true</AllowOverbooking>
        <UseCurrentPrice>true</UseCurrentPrice>
      </Push_ModifyStay_RQ>
    `;
  }

  /**
   * Check if RU error is tolerated (allows DB fallback)
   */
  private isToleratedError(ruStatus: string): boolean {
    return [
      'DateTo cannot be in the past',
      'You can only modify stay in confirmed reservation.',
    ].includes(ruStatus);
  }

  /**
   * EMERGENCY FALLBACK: Update DB directly (only for tolerated RU errors)
   * Also sets sync_with_ru = False when updating directly
   */
  private async updateDbDirectly(
    reservationId: string,
    newAlreadyPaid: number,
    oldAlreadyPaid: number,
  ) {
    this.logger.warn(
      `FALLBACK: Updating already_paid directly in DB for reservation ${reservationId}: ${oldAlreadyPaid} -> ${newAlreadyPaid}`,
    );

    await this.dataSource.query(
      `UPDATE reservations SET already_paid = ?, sync_with_ru = 0 WHERE reservation_id = ?`,
      [newAlreadyPaid, reservationId],
    );
  }

  /**
   * Log successful operation
   */
  private async logSuccess(
    reservationId: string,
    operationType: string,
    data: any,
  ) {
    try {
      await this.sendAdminApiLog(
        'reservation',
        reservationId,
        'already_paid_update',
        {
          operation: operationType,
          ...data,
        },
      );
    } catch (error) {
      this.logger.error(
        `Failed to log success for reservation ${reservationId}:`,
        error,
      );
    }
  }

  /**
   * Log error and send alerts
   */
  private async logError(
    reservationId: string,
    operationType: string,
    error: string,
    data: any,
  ) {
    this.logger.error(
      `Already paid update failed for reservation ${reservationId}: ${error}`,
      data,
    );

    try {
      await this.sendAdminApiLog(
        'reservation',
        reservationId,
        'already_paid_update_failed',
        {
          operation: operationType,
          error,
          ...data,
        },
      );
    } catch (logError) {
      this.logger.error(
        `Failed to log error for reservation ${reservationId}:`,
        logError,
      );
    }
  }

  /**
   * Get API key ID from team collection when user is team member
   */
  private async getApiKeyIdFromTeam(userEmail: string): Promise<string | null> {
    try {
      // Find user by email
      const user = await this.userModel.findOne({ email: userEmail }).exec();
      if (!user) {
        this.logger.warn(`User not found for email: ${userEmail}`);
        return null;
      }

      // Find team where user is a member
      const team = await this.teamModel
        .findOne({
          $or: [{ owner: user._id }, { members: user._id }],
        })
        .populate('owner')
        .exec();

      if (!team) {
        this.logger.warn(`User ${userEmail} is not a member of any team`);
        return null;
      }

      // Get the first active Rentals United API key of the team owner
      const ownerApiKey = await this.apikeyModel
        .findOne({
          owner: (team.owner as any)._id,
          name: ApiKeyNames.RentalsUnited,
          active: true,
        })
        .exec();

      if (!ownerApiKey) {
        this.logger.warn(
          `No active Rentals United API key found for team owner`,
        );
        return null;
      }

      return ownerApiKey._id.toString();
    } catch (error) {
      this.logger.error('Error getting API key from team:', error);
      return null;
    }
  }

  /**
   * Send admin API log
   */
  private async sendAdminApiLog(
    keyType: string,
    key: string,
    logType: string,
    data: any,
  ) {
    try {
      const apiUrl =
        'https://gn6slmok95.execute-api.us-east-1.amazonaws.com/dev/admin-api/logs';
      const payload = {
        key_type: keyType,
        key,
        log_type: logType,
        data: JSON.stringify(data),
      };
      const headers = {
        'Content-Type': 'application/json',
      };
      await firstValueFrom(
        this.httpService.post(apiUrl, payload, {
          headers,
          validateStatus: (s) => s < 500,
        }),
      );
    } catch (e) {
      // ignore logging failures
      this.logger.warn('Failed to send admin API log:', e.message);
    }
  }
}
