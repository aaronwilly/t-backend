// src/services/reservation-quote.service.ts
import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ExternalPricingApiService } from './external-pricing-api.service';
import {
  CancellationFeeOption,
  CreationQuoteResponseDto,
  GetCreationQuoteDto,
  GetQuote2Dto,
  QuoteType,
} from './dto/get-quote.dto';
import { HttpService } from '@nestjs/axios';
import { lastValueFrom } from 'rxjs';
import { GuestyService } from 'src/pms/connectorServices/guesty.service';
import { RentalsUnitedService } from 'src/pms/connectorServices/rentalsUnited.service';
import { ApiKey, ApiKeyNames } from 'src/apikey/schemas/apikey.schema';
import * as moment from 'moment';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
interface PricingParam {
  [key: string]: {
    value: string;
    hierarchy: { level: string; name: string };
  };
}
interface PricingResponse {
  data: PricingParam[];
}
@Injectable()
export class ReservationQuoteService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly http: HttpService,
    private readonly guestyService: GuestyService,
    private readonly rentalsUnitedService: RentalsUnitedService,
    @InjectModel(ApiKey.name, 'listings')
    private readonly apikeyModel: Model<ApiKey>,
    private readonly externalPricingService: ExternalPricingApiService,
  ) {}
  private readonly logger = new Logger(ReservationQuoteService.name);

  /** days between two YYYY-MM-DD dates */
  private getDays(start: string, end: string): number {
    const s = new Date(start).getTime();
    const e = new Date(end).getTime();
    const diff = e - s;
    return Math.ceil(diff / (1000 * 60 * 60 * 24));
  }

  /** days from today to a YYYY-MM-DD date */
  private dateToDaysFromNow(date: string): number {
    const today = new Date(new Date().toISOString().slice(0, 10)).valueOf();
    const target = new Date(date).valueOf();
    return Math.round((target - today) / (1000 * 60 * 60 * 24));
  }

  /** fetch reservation + pricing */
  private async getResInfo(resId: string) {
    const sql = `
      SELECT r.*
      FROM reservations r
      JOIN perm_res pr ON r.reservation_id = pr.reservation_id
      WHERE r.reservation_id = ?
      `;
    const rows: any[] = await this.ds.query(sql, [resId]);
    if (!rows.length)
      throw new NotFoundException(`Reservation ${resId} not found`);
    const r = rows[0];
    return {
      reservation_id: r.reservation_id,
      date_from: r.date_from,
      date_to: r.date_to,
      multiunit_id: r.multiunit_id,
      client_price: r.client_price ? parseFloat(r.client_price) : 0,
      already_paid: r.already_paid ? parseFloat(r.already_paid) : 0,
      nightly_rate_with_fee: r.nightly_rate_with_fee
        ? parseFloat(r.nightly_rate_with_fee)
        : 0,
      number_of_guests: r.number_of_guests
        ? parseInt(r.number_of_guests, 10)
        : 0,
      chargeable_price: r.chargeable_price
        ? parseInt(r.chargeable_price, 10)
        : 0,
    };
  }

  /** checks overlap with existing manual blocks in DB for given multiunit and date range */
  private async hasOverlapWithBlocks(
    multiunitId: string,
    from: string,
    to: string,
  ): Promise<boolean> {
    // Any reservation marked as Block overlapping [from, to)
    // Overlap condition: (r.date_from < to) AND (r.date_to > from)
    const sql = `
      SELECT 1
      FROM reservations r
      WHERE r.multiunit_id = ?
        AND r.reservation_status = 'Block'
        AND DATE(r.date_from) < DATE(?)
        AND DATE(r.date_to) > DATE(?)
      LIMIT 1
    `;
    const rows = await this.ds.query(sql, [multiunitId, to, from]);
    return rows.length > 0;
  }

  /** Get API credentials for Rentals United */
  private async getApiCredentials(apiKeyId: string): Promise<{
    username: string;
    password: string;
  } | null> {
    try {
      const apiKey = await this.apikeyModel.findById(apiKeyId);
      if (!apiKey || apiKey.name !== ApiKeyNames.RentalsUnited) {
        throw new Error(
          `Invalid or missing Rentals United API key for ID: ${apiKeyId}`,
        );
      }

      const decryptedPassword = await this.guestyService.getDecryptedToken(
        ApiKeyNames.RentalsUnited,
        apiKey.rentalsUnitedPassword,
      );

      const credentials = {
        username: apiKey.rentalsUnitedUsername,
        password: decryptedPassword,
      };
      return credentials;
    } catch (error) {
      this.logger.error('Error fetching API credentials:', error);
      return null;
    }
  }

  /** Get current minimum stay and available units from Rentals United API */
  private async getCalendarAvailabilityForQuote(
    propertyId: string,
    dateFrom: string,
    dateTo: string,
    apiKeyId: string,
  ): Promise<{ minStay: number | null; availableUnits: number | null } | null> {
    try {
      // Get Rentals United credentials
      const credentials = await this.getApiCredentials(apiKeyId);
      if (!credentials) {
        this.logger.warn(
          'No Rentals United credentials found for property:',
          propertyId,
        );
        return null;
      }

      const decryptedPassword = await this.guestyService.getDecryptedToken(
        ApiKeyNames.RentalsUnited,
        credentials.password,
      );

      // Fetch calendar data from Rentals United
      const calendarData =
        await this.rentalsUnitedService.fetchPropertyAvailabilityCalendar({
          rentalsUnitedUsername: credentials.username,
          rentalsUnitedPassword: decryptedPassword,
          propertyId,
          dateFrom: moment(dateFrom).format('YYYY-MM-DD'),
          dateTo: moment(dateTo).format('YYYY-MM-DD'),
        });

      if (
        calendarData &&
        calendarData.calendar &&
        calendarData.calendar.length > 0
      ) {
        this.logger.log(
          'Rentals United calendar availability data for quote:',
          calendarData,
        );

        // Get the first day's data as reference for minimum stay and available units
        const firstDay = calendarData.calendar[0];

        return {
          minStay: firstDay.minimumStay || null,
          availableUnits: firstDay.unitsAvailable || null,
        };
      }

      return null;
    } catch (error) {
      this.logger.error(
        'Error fetching calendar availability from Rentals United for quote:',
        error,
      );
      return null;
    }
  }

  /** replicate get_cancellation_policy */
  private getCancellationPolicy(
    rate: number,
    pre: number,
    post: number,
    oldFrom: string,
    oldTo: string,
    waive: boolean,
  ): {
    cost: number;
    penalty: number;
    penalty_calculation?: {
      days_before_checkin: number;
      penalty_rate: number;
      zone_description: string;
      base_penalty: number;
      max_cap: number;
      final_penalty: number;
      is_capped: boolean;
      nightly_rate: number;
      nights_removed: number;
    };
  } {
    const startCheck = this.dateToDaysFromNow(oldFrom);
    const endCheck = startCheck + pre;
    const startOut = this.dateToDaysFromNow(oldTo) + post;
    const endOut = this.dateToDaysFromNow(oldTo);

    const arr: number[] = [
      ...Array.from(
        { length: endCheck - startCheck },
        (_, i) => startCheck + i,
      ),
      ...Array.from({ length: endOut - startOut }, (_, i) => startOut + i),
    ];

    // Calculate penalty rate based on days before check-in
    const daysBeforeCheckin = startCheck;
    const penaltyRate = daysBeforeCheckin <= 5 ? 100 : 50;
    const zoneDescription =
      daysBeforeCheckin <= 5 ? '≤5 days = 100%' : '>5 days = 50%';

    const mult: number[] = arr.map((d) => (d <= 5 ? 1 : 0.5));
    if (waive) mult.fill(0);
    const basePenalty = mult.reduce((sum, v) => sum + v * rate, 0);
    const maxCap = 7 * rate;
    const cappedPenalty = Math.min(basePenalty, maxCap);
    const isCapped = basePenalty > maxCap;
    const nightsRemoved = Math.abs(pre + post);

    const cost = rate * (pre + post) + cappedPenalty;

    return {
      cost,
      penalty: cappedPenalty,
      penalty_calculation: {
        days_before_checkin: daysBeforeCheckin,
        penalty_rate: penaltyRate,
        zone_description: zoneDescription,
        base_penalty: parseFloat(basePenalty.toFixed(2)),
        max_cap: parseFloat(maxCap.toFixed(2)),
        final_penalty: parseFloat(cappedPenalty.toFixed(2)),
        is_capped: isCapped,
        nightly_rate: parseFloat(rate.toFixed(2)),
        nights_removed: nightsRemoved,
      },
    };
  }

  /** Get price using external pricing API for modifications/extensions - uses get_quote endpoint */
  private async getFspPrice(
    start_date: string,
    property_id: string,
    los: number,
    stay_los: number,
  ): Promise<number> {
    try {
      // For modifications/extensions, we need to use the get_quote endpoint
      // We need original reservation dates to calculate the quote properly

      // Calculate end date from start date and length of stay
      const end_date = new Date(start_date);
      end_date.setDate(end_date.getDate() + los);
      const end_date_str = end_date.toISOString().slice(0, 10);

      // IMPORTANT: This method is used for extension segments in modifications
      // We should use get_quote endpoint, but we need original dates for context
      // For now, we'll use getDiscountedPrice as a fallback for individual segments
      // The main quote logic will use getQuotePrice with proper original dates

      const price = await this.externalPricingService.getDiscountedPrice(
        property_id,
        start_date,
        end_date_str,
      );

      this.logger.debug(
        `External pricing API (segment): multiunit=${property_id} start=${start_date} end=${end_date_str} los=${los} stay_los=${stay_los} price=${price}`,
      );

      return price;
    } catch (error) {
      this.logger.error(
        `Failed to get external price: ${error.message}`,
        error.stack,
      );

      // Fallback to old FSP method if external API fails
      this.logger.warn(
        `Falling back to FSP pricing for multiunit ${property_id}`,
      );
      return this.getFspPriceFallback(start_date, property_id, los, stay_los);
    }
  }

  /** Get modification/extension quote using the correct get_quote endpoint */
  private async getModificationQuotePrice(
    originalStartDate: string,
    originalEndDate: string,
    newStartDate: string,
    newEndDate: string,
    multiunitId: string,
  ): Promise<number> {
    try {
      // Use the get_quote endpoint for modifications/extensions
      const quoteCost = await this.externalPricingService.getQuotePrice(
        multiunitId,
        newStartDate,
        newEndDate,
        originalStartDate,
        originalEndDate,
      );

      this.logger.debug(
        `Modification quote: multiunit=${multiunitId} original=${originalStartDate}-${originalEndDate} -> new=${newStartDate}-${newEndDate} cost=${quoteCost}`,
      );

      return quoteCost;
    } catch (error) {
      this.logger.error(
        `Failed to get modification quote: ${error.message}`,
        error.stack,
      );

      // Fallback: calculate using individual segments with getFspPrice
      this.logger.warn(
        `Falling back to segment-based pricing for multiunit ${multiunitId}`,
      );

      const originalLen = this.getDays(originalStartDate, originalEndDate);
      const newLen = this.getDays(newStartDate, newEndDate);
      const preLen = this.getDays(newStartDate, originalStartDate);
      const postLen = this.getDays(originalEndDate, newEndDate);

      let cost = 0;
      if (preLen > 0) {
        cost += await this.getFspPrice(
          newStartDate,
          multiunitId,
          preLen,
          newLen,
        );
      }
      if (postLen > 0) {
        cost += await this.getFspPrice(
          originalEndDate,
          multiunitId,
          postLen,
          newLen,
        );
      }

      return cost;
    }
  }

  /** Fallback FSP pricing method (kept for emergencies) */
  private async getFspPriceFallback(
    start_date: string,
    property_id: string,
    los: number,
    stay_los: number,
  ): Promise<number> {
    // Try exact melted row first using explicit columns (more robust than id)
    const meltedRows = await this.ds.query(
      `SELECT price FROM fspPricingMelted 
       WHERE property_id = ? AND DATE(start_date) = DATE(?) AND los = ? 
       LIMIT 1`,
      [property_id, start_date, los],
    );

    let original_price: number;
    let usedNightlyFallback = false;
    if (meltedRows.length !== 1) {
      // Fallback: sum nightly prices from nightly_prices table for the date range
      const end = new Date(start_date);
      end.setDate(end.getDate() + los);
      const end_str = end.toISOString().slice(0, 10);

      const sumRows = await this.ds.query(
        `SELECT SUM(price) AS total_price, COUNT(*) AS nights_found
         FROM nightly_prices
         WHERE multiunit_id = ? AND DATE(date) >= DATE(?) AND DATE(date) < DATE(?)`,
        [property_id, start_date, end_str],
      );

      const total = Number(sumRows?.[0]?.total_price || 0);
      const nightsFound = Number(sumRows?.[0]?.nights_found || 0);
      original_price = total;
      usedNightlyFallback = true;
      this.logger.debug(
        `FSP fallback pricing source=nightly_fallback property=${property_id} start=${start_date} los=${los} stay_los=${stay_los} nights_found=${nightsFound} total=${total}`,
      );
    } else {
      const price = Number(meltedRows[0].price);
      // Undo old stay discount to reconstruct original_price
      const old_pct = Math.sqrt(los / 30);
      const disc = Math.min(old_pct * 0.3, 0.3);
      original_price = price / (1 - disc);
      this.logger.debug(
        `FSP fallback pricing source=melted property=${property_id} start=${start_date} los=${los} stay_los=${stay_los} price=${price}`,
      );
    }

    // Apply monthly discount based on final stay length
    if (usedNightlyFallback) {
      // Nightly fallback: use linear min(1, stay_los/30)
      const pct = Math.min(1, stay_los / 30);
      const disc2 = Math.min(pct * 0.3, 0.3);
      return original_price * (1 - disc2);
    } else {
      // Melted FSP: keep sqrt logic (backward-compatible with Python)
      const new_pct = Math.sqrt(stay_los / 30);
      const disc2 = Math.min(new_pct * 0.3, 0.3);
      return original_price * (1 - disc2);
    }
  }

  /** the 1:1 port of get_modification_cost */
  // inside ReservationQuoteService…

  async getQuote(dto: GetQuote2Dto) {
    const {
      reservation_id,
      date_from,
      date_to,
      type,
      quote_type = QuoteType.CURRENT_RATE,
      cancellation_fee_option,
      custom_fee,
      percentage,
      waive_cancellation_fee = false,
      number_of_guests = 0,
      multiunit_id,
      split_reservation = false,
      second_date_from,
      second_date_to,
      penalty_option,
      penalty_custom_amount,
      penalty_custom_percentage,
    } = dto;

    const res = await this.getResInfo(reservation_id);

    // ─── Cancellation ────────────────────────────────────────────
    if (type === 'cancellation') {
      let cancellationFeeAmount = 0;

      // Ensure we have valid numbers to work with
      const clientPrice = res.client_price || 0;
      const alreadyPaid = res.already_paid || 0;

      // Calculate cancellation fee based on option
      switch (cancellation_fee_option) {
        case CancellationFeeOption.CUSTOM:
          cancellationFeeAmount = custom_fee || 0;
          break;
        case CancellationFeeOption.PERCENTAGE:
          cancellationFeeAmount = ((percentage || 0) / 100) * clientPrice;
          break;
        case CancellationFeeOption.HALF:
          cancellationFeeAmount = 0.5 * clientPrice;
          break;
        case CancellationFeeOption.FULL:
          cancellationFeeAmount = 0;
          break;
        case CancellationFeeOption.DEFAULT_POLICY:
        default:
          // Default to 50% if no option is specified
          cancellationFeeAmount = 0.5 * clientPrice;
          break;
      }

      // Apply global maximum cap if not custom fee
      if (cancellation_fee_option !== CancellationFeeOption.CUSTOM) {
        const lengthOfStay = this.getDays(res.date_from, res.date_to);
        const nightlyRate =
          res.nightly_rate_with_fee ||
          (lengthOfStay > 0 ? clientPrice / lengthOfStay : 0);
        const maxFeeCap = 7 * nightlyRate;
        cancellationFeeAmount = Math.min(cancellationFeeAmount, maxFeeCap);
      }

      // Calculate refund: what was paid minus cancellation fee, but not less than 0
      const refundAmount = Math.max(0, alreadyPaid - cancellationFeeAmount);

      // Create message based on cancellation fee option
      let message = '';
      let cancellationPolicy = '';

      switch (cancellation_fee_option) {
        case CancellationFeeOption.CUSTOM:
          message = `Cancellation fee set to custom amount: ${Math.round(cancellationFeeAmount * 100) / 100}. Refund: ${Math.round(refundAmount * 100) / 100}`;
          cancellationPolicy = 'Custom fee';
          break;
        case CancellationFeeOption.PERCENTAGE:
          message = `Cancellation fee calculated with ${percentage}% of original price (${Math.round(cancellationFeeAmount * 100) / 100}). Refund: ${Math.round(refundAmount * 100) / 100}`;
          cancellationPolicy = `${percentage}% of original price`;
          break;
        case CancellationFeeOption.HALF:
          message = `Cancellation fee calculated with 50% of original price (${Math.round(cancellationFeeAmount * 100) / 100}). Refund: ${Math.round(refundAmount * 100) / 100}`;
          cancellationPolicy = '50% of original price';
          break;
        case CancellationFeeOption.FULL:
          message = `Full refund granted - no cancellation fee (${Math.round(cancellationFeeAmount * 100) / 100}). Refund: ${Math.round(refundAmount * 100) / 100}`;
          cancellationPolicy = 'Full refund (0% cancellation fee)';
          break;
        case CancellationFeeOption.DEFAULT_POLICY:
        default:
          message = `Cancellation fee calculated with default policy 50% of original price (${Math.round(cancellationFeeAmount * 100) / 100}). Refund: ${Math.round(refundAmount * 100) / 100}`;
          cancellationPolicy = 'Default policy (50%)';
          break;
      }

      const lengthOfStay = this.getDays(res.date_from, res.date_to);
      const nightlyRate =
        res.nightly_rate_with_fee ||
        (lengthOfStay > 0 ? clientPrice / lengthOfStay : 0);
      const maxFeeCap = 7 * nightlyRate;
      const today = new Date();
      const checkInDate = new Date(res.date_from);
      const daysBeforeCheckIn = Math.ceil(
        (checkInDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24),
      );

      return {
        cancellation_fee: Math.round(cancellationFeeAmount * 100) / 100,
        refund_amount: Math.round(refundAmount * 100) / 100,
        message,
        breakdown: {
          original_reservation_total: Math.round(clientPrice * 100) / 100,
          already_paid: Math.round(alreadyPaid * 100) / 100,
          days_before_checkin: daysBeforeCheckIn,
          cancellation_policy_applied: cancellationPolicy,
          calculated_fee_before_cap:
            Math.round(
              (cancellation_fee_option === CancellationFeeOption.CUSTOM
                ? cancellationFeeAmount
                : cancellation_fee_option === CancellationFeeOption.PERCENTAGE
                  ? ((percentage || 0) / 100) * clientPrice
                  : cancellation_fee_option === CancellationFeeOption.FULL
                    ? 0
                    : 0.5 * clientPrice) * 100,
            ) / 100,
          nightly_rate: Math.round(nightlyRate * 100) / 100,
          max_fee_cap: Math.round(maxFeeCap * 100) / 100,
          final_cancellation_fee: Math.round(cancellationFeeAmount * 100) / 100,
          refund_amount: Math.round(refundAmount * 100) / 100,
        },
      };
    }

    // ─── Split Reservation Handling ──────────────────────────────
    if (split_reservation && type === 'modification') {
      if (!second_date_from || !second_date_to) {
        throw new BadRequestException(
          'second_date_from and second_date_to are required for split reservations',
        );
      }

      // Calculate nights for each part
      const firstResLos = this.getDays(date_from, date_to);
      const secondResLos = this.getDays(second_date_from, second_date_to);
      const totalCombinedNights = firstResLos + secondResLos;

      if (firstResLos <= 0 || secondResLos <= 0) {
        throw new BadRequestException(
          'Both reservation parts must have positive length of stay',
        );
      }

      // Calculate proportional prices based on combined total nights
      const originalPrice = res.client_price || 0;
      const firstResPrice = Math.round(
        (originalPrice * firstResLos) / totalCombinedNights,
      );
      const secondResPrice = Math.round(
        (originalPrice * secondResLos) / totalCombinedNights,
      );

      // Calculate cost difference (split reservations typically have no additional cost)
      const totalNewPrice = firstResPrice + secondResPrice;
      const costDifference = totalNewPrice - originalPrice;

      return {
        extension_cost: Math.round(costDifference * 100) / 100,
        message: `Split reservation quote: Original ${this.getDays(res.date_from, res.date_to)} nights (${originalPrice}) split into ${firstResLos} nights (${firstResPrice}) + ${secondResLos} nights (${secondResPrice})`,
        breakdown: {
          split_reservation: true,
          original_reservation: {
            date_from: res.date_from,
            date_to: res.date_to,
            nights: this.getDays(res.date_from, res.date_to),
            price: Math.round(originalPrice * 100) / 100,
          },
          first_reservation: {
            date_from,
            date_to,
            nights: firstResLos,
            price: Math.round(firstResPrice * 100) / 100,
            proportion: `${firstResLos}/${totalCombinedNights}`,
          },
          second_reservation: {
            date_from: second_date_from,
            date_to: second_date_to,
            nights: secondResLos,
            price: Math.round(secondResPrice * 100) / 100,
            proportion: `${secondResLos}/${totalCombinedNights}`,
          },
          total_combined_nights: totalCombinedNights,
          total_new_price: Math.round(totalNewPrice * 100) / 100,
          cost_difference: Math.round(costDifference * 100) / 100,
          change_cost: Math.round(costDifference * 100) / 100,
          additional_guest_cost: 0,
          change_in_guests: 0,
          extension_nightly_rate: 0,
          ext_los: 0,
          penalty: 0,
          switching_property: 0,
          original_client_price: Math.round(originalPrice * 100) / 100,
          refundable_amount:
            costDifference < 0
              ? Math.round(Math.abs(costDifference) * 100) / 100
              : 0,
          future_owed:
            costDifference > 0 ? Math.round(costDifference * 100) / 100 : 0,
        },
      };
    }

    // ─── Compute diffs & flags ────────────────────────────────────
    const oldLen = this.getDays(res.date_from, res.date_to);
    const newLen = this.getDays(date_from, date_to);
    const preLen = this.getDays(date_from, res.date_from);
    const postLen = this.getDays(res.date_to, date_to);
    const extLen = preLen + postLen;
    this.logger.debug(`getQuote preLen=${preLen}, postLen=${postLen}`);
    const switching = res.multiunit_id !== multiunit_id;
    const oldG = res.number_of_guests;
    const newG = number_of_guests || oldG;
    const guestDiff = newG - oldG;

    if (type === 'extension' && extLen <= 0)
      throw new BadRequestException(`${extLen} days extension not supported`);

    // Check if dates actually changed (date shift scenario)
    const datesChanged = date_from !== res.date_from || date_to !== res.date_to;

    // Allow modifications with date shifts even if extLen = 0
    if (type === 'modification' && extLen > 0 && !datesChanged)
      throw new BadRequestException(
        `${extLen} days modification not supported`,
      );

    // Quote type override for negative extensions (non-switching)
    let message = '';
    let currentQuoteType = quote_type;
    if (
      extLen < 0 &&
      !switching &&
      currentQuoteType !== QuoteType.CURRENT_RATE
    ) {
      message += `Ignoring ${currentQuoteType} and using current rate because extension is negative. `;
      currentQuoteType = QuoteType.CURRENT_RATE;
    }

    let cost = 0,
      penalty = 0;
    const rate =
      res.nightly_rate_with_fee || (oldLen > 0 ? res.client_price / oldLen : 0);

    // Track segment costs for per-segment nightly rates
    const preSegmentCost = 0;
    const postSegmentCost = 0;

    // Track penalty calculation details for default policy
    let penaltyCalculation: any = undefined;

    // ─── Core cost / penalty ─────────────────────────────────────
    if (currentQuoteType === QuoteType.CURRENT_RATE) {
      if (extLen < 0) {
        // Check if custom penalty options are provided
        if (type === 'modification' && penalty_option) {
          // Calculate cost without penalty first
          const totalReduction = Math.abs(preLen + postLen);
          cost = -rate * totalReduction;

          // Apply custom penalty instead of default cancellation policy
          if (penalty_option === '50_percent') {
            penalty = Math.abs(cost) * 0.5;
            message += `50% modification penalty applied (${penalty.toFixed(2)}). `;
          } else if (
            penalty_option === 'custom_amount' &&
            penalty_custom_amount !== undefined
          ) {
            penalty = penalty_custom_amount;
            message += `Custom modification penalty applied (${penalty.toFixed(2)}). `;
          } else if (
            penalty_option === 'custom_percent' &&
            penalty_custom_percentage !== undefined
          ) {
            penalty = Math.abs(cost) * (penalty_custom_percentage / 100);
            message += `${penalty_custom_percentage}% modification penalty applied (${penalty.toFixed(2)}). `;
          }

          // Add penalty to cost (making it less negative or positive)
          cost += penalty;
        } else {
          // Use default cancellation policy
          const policyResult = this.getCancellationPolicy(
            rate,
            preLen,
            postLen,
            res.date_from,
            res.date_to,
            waive_cancellation_fee,
          );
          cost = policyResult.cost;
          penalty = policyResult.penalty;
          penaltyCalculation = policyResult.penalty_calculation;
        }
      } else {
        cost = rate * extLen;
      }
    } else {
      if (extLen < 0) {
        // Check if custom penalty options are provided
        if (type === 'modification' && penalty_option) {
          // Calculate cost without penalty first
          const totalReduction = Math.abs(preLen + postLen);
          cost = -rate * totalReduction;

          // Apply custom penalty instead of default cancellation policy
          if (penalty_option === '50_percent') {
            penalty = Math.abs(cost) * 0.5;
            message += `50% modification penalty applied (${penalty.toFixed(2)}). `;
          } else if (
            penalty_option === 'custom_amount' &&
            penalty_custom_amount !== undefined
          ) {
            penalty = penalty_custom_amount;
            message += `Custom modification penalty applied (${penalty.toFixed(2)}). `;
          } else if (
            penalty_option === 'custom_percent' &&
            penalty_custom_percentage !== undefined
          ) {
            penalty = Math.abs(cost) * (penalty_custom_percentage / 100);
            message += `${penalty_custom_percentage}% modification penalty applied (${penalty.toFixed(2)}). `;
          }

          // Add penalty to cost (making it less negative or positive)
          cost += penalty;
        } else {
          // Use default cancellation policy
          const policyResult = this.getCancellationPolicy(
            rate,
            preLen,
            postLen,
            res.date_from,
            res.date_to,
            waive_cancellation_fee,
          );
          cost = policyResult.cost;
          penalty = policyResult.penalty;
          penaltyCalculation = policyResult.penalty_calculation;
        }
      } else {
        // CRITICAL: For non-CURRENT_RATE quote types (custom, etc.), use external pricing API
        if (switching) {
          // For property switching, calculate the difference between new property price and old price
          const newPropertyCost = await this.getModificationQuotePrice(
            res.date_from,
            res.date_to,
            date_from,
            date_to,
            multiunit_id,
          );
          cost = newPropertyCost - res.client_price;
        } else {
          // For extensions/modifications on same property, use get_quote endpoint
          const modificationCost = await this.getModificationQuotePrice(
            res.date_from,
            res.date_to,
            date_from,
            date_to,
            res.multiunit_id,
          );
          cost = modificationCost;

          this.logger.debug(
            `getQuote modification cost=${modificationCost} for ${res.date_from}-${res.date_to} -> ${date_from}-${date_to}`,
          );
        }
      }
    }

    // ─── "No change in length" message ────────────────────────────
    if (extLen === 0 && cost !== 0) {
      message += switching
        ? `Stay length unchanged but property switched, cost=${cost}`
        : `Stay length unchanged but cost adjusted to ${cost || ''}`;
    }

    // ─── Additional‐guest pricing ─────────────────────────────────
    let additional_guest_cost = 0;
    if (guestDiff > 0) {
      try {
        const resp = await lastValueFrom(
          this.http.get<PricingResponse>(
            `https://api.gptpricing.com/market/user-pricings?propertyId=${multiunit_id}`,
            { validateStatus: (s) => s < 500 }, // don’t throw on 4xx
          ),
        );
        if (resp.status === 200 && Array.isArray(resp.data.data)) {
          const params = resp.data.data.reduce<Record<string, number>>(
            (acc, entry) => {
              const [key, info] = Object.entries(entry)[0];
              acc[key] = Number(info.value);
              return acc;
            },
            {},
          );

          const base = params.additional_guest_base ?? 0;
          const prevOverBase = Math.max(oldG - base, 0);
          const currOverBase = newG - base;
          const newOverBase = Math.max(currOverBase - prevOverBase, 0);
          this.logger.debug(
            `guest pricing base=${base}, prevOverBase=${prevOverBase}, currOverBase=${currOverBase}, newOverBase=${newOverBase}`,
          );

          additional_guest_cost =
            newOverBase *
            ((params.additional_guest_price_per_night ?? 0) * newLen +
              (params.additional_guest_price_per_stay ?? 0));

          if (additional_guest_cost > 0) {
            message += ` Additional guest cost of ${additional_guest_cost} added.`;
          }
        } else {
          this.logger.warn(
            `Pricing API returned HTTP ${resp.status}, skipping guest cost`,
          );
        }
      } catch (err) {
        this.logger.error(
          `Unable to fetch guest-pricing for ${multiunit_id}, defaulting to 0`,
          (err as Error).stack,
        );
      }
    }

    cost += additional_guest_cost;
    // ─── Extension nightly rate per Python logic ────────────────
    let extension_nightly_rate: number;
    if (
      currentQuoteType === QuoteType.CURRENT_RATE &&
      extLen < 0 &&
      !switching
    ) {
      extension_nightly_rate = -rate;
    } else if (extLen < 0 && switching) {
      extension_nightly_rate = cost / Math.abs(extLen);
    } else {
      extension_nightly_rate = extLen === 0 ? 0 : cost / extLen;
    }

    const pre_extension_nightly_rate =
      preLen > 0 ? Math.round((preSegmentCost / preLen) * 100) / 100 : 0;
    const post_extension_nightly_rate =
      postLen > 0 ? Math.round((postSegmentCost / postLen) * 100) / 100 : 0;

    // ─── Owed/refundable ──────────────────────────────────────────
    const owed = res.client_price - res.already_paid + cost;
    const refundable_amount =
      owed < 0 ? Math.round(Math.abs(owed) * 100) / 100 : 0;
    const future_owed = owed > 0 ? Math.round(owed * 100) / 100 : 0;

    return {
      extension_cost: Math.round(cost * 100) / 100,
      message,
      breakdown: {
        change_cost: Math.round(cost * 100) / 100,
        additional_guest_cost: Math.round(additional_guest_cost * 100) / 100,
        change_in_guests: guestDiff,
        extension_nightly_rate: Math.round(extension_nightly_rate * 100) / 100,
        pre_extension_nightly_rate,
        post_extension_nightly_rate,
        pre_extension_cost: Math.round(preSegmentCost * 100) / 100,
        post_extension_cost: Math.round(postSegmentCost * 100) / 100,
        pre_extension_los: preLen,
        post_extension_los: postLen,
        ext_los: extLen,
        penalty: Math.round(penalty * 100) / 100,
        switching_property: switching ? 1 : 0,
        original_client_price: Math.round(res.client_price * 100) / 100,
        refundable_amount,
        future_owed,
        ...(penaltyCalculation && { penalty_calculation: penaltyCalculation }),
      },
    };
  }

  /** Quote for new reservation creation (no existing reservation_id) */
  async getCreationQuote(
    dto: GetCreationQuoteDto,
  ): Promise<CreationQuoteResponseDto> {
    const {
      multiunit_id,
      date_from,
      date_to,
      number_of_guests = 1,
    } = dto as any;

    // Array to collect warnings instead of throwing errors
    const warnings: string[] = [];

    // Note: Block overlap check removed for multi-unit properties
    // For multi-units with multiple subunits, checking block overlap at the multiunit level
    // is incorrect as one subunit being blocked doesn't mean all are blocked.
    // The availability check below properly verifies if units are available.

    // 1) Compute nights and price using FSP pricing (same approach as modification quotes)
    const nights = this.getDays(date_from, date_to);
    if (nights <= 0) {
      throw new BadRequestException('date_to must be after date_from');
    }

    // 2) Check availability and minimum stay requirements
    try {
      const availabilityCheck = await this.getCalendarAvailabilityForQuote(
        multiunit_id,
        date_from,
        date_to,
        dto.api_key_id,
      );

      if (availabilityCheck) {
        const { minStay, availableUnits } = availabilityCheck;

        // Check if there are available units
        if (availableUnits !== null && availableUnits < 1) {
          warnings.push(
            `No units available for the selected dates (${date_from} to ${date_to})`,
          );
        }

        // Check minimum stay requirements
        if (minStay !== null && minStay > nights) {
          warnings.push(
            `Minimum stay requirement of ${minStay} nights is not met. Your reservation is ${nights} nights.`,
          );
        }
      } else {
        warnings.push(
          'Unable to check property availability from Rentals United.',
        );
      }
    } catch (error) {
      this.logger.warn(`Availability check failed for quote: ${error.message}`);
      warnings.push(
        'Unable to verify availability - please check with property directly.',
      );
    }

    const basePrice = await this.getFspPrice(
      date_from,
      multiunit_id,
      nights,
      nights,
    );

    // 3) Additional guest pricing (reuse same market pricing params if available)
    let additionalGuestCost = 0;
    try {
      const resp = await lastValueFrom(
        this.http.get<PricingResponse>(
          `https://api.gptpricing.com/market/user-pricings?propertyId=${multiunit_id}`,
          { validateStatus: (s) => s < 500 },
        ),
      );
      if (resp.status === 200 && Array.isArray(resp.data.data)) {
        const params = resp.data.data.reduce<Record<string, number>>(
          (acc, entry) => {
            const [key, info] = Object.entries(entry)[0];
            acc[key] = Number((info as any).value);
            return acc;
          },
          {},
        );

        const baseGuests = params.additional_guest_base ?? 0;
        const overBase = Math.max((number_of_guests ?? 1) - baseGuests, 0);
        additionalGuestCost =
          overBase *
          ((params.additional_guest_price_per_night ?? 0) * nights +
            (params.additional_guest_price_per_stay ?? 0));
      }
    } catch (err) {
      this.logger.warn(
        `Guest-pricing not available for ${multiunit_id}; defaulting to 0 additional guest cost.`,
      );
    }

    const clientPrice =
      Math.round((basePrice + additionalGuestCost) * 100) / 100;
    const nightlyRate = Math.round((clientPrice / nights) * 100) / 100;
    // Create response message with warning indicator if needed
    let message = `Calculated creation quote for ${nights} nights${additionalGuestCost ? ' with additional guest cost' : ''}.`;
    if (warnings.length > 0) {
      message += ` Note: ${warnings.length} availability warning${warnings.length > 1 ? 's' : ''} found.`;
    }

    return {
      client_price: clientPrice,
      message,
      breakdown: {
        nights,
        base_price: Math.round(basePrice * 100) / 100,
        additional_guest_cost: Math.round(additionalGuestCost * 100) / 100,
        nightly_rate: nightlyRate,
        number_of_guests: number_of_guests ?? 1,
      },
      warnings: warnings.length > 0 ? warnings : undefined,
    };
  }
}
