import { Injectable, HttpException, HttpStatus } from '@nestjs/common';
import { ModifyReservationDto } from './dto/modify-reservation.dto';
import { DataSource } from 'typeorm';
import { HttpService } from '@nestjs/axios';
import { GuestyService } from 'src/pms/connectorServices/guesty.service';
import { InjectModel } from '@nestjs/mongoose';
import { User } from 'src/users/schemas/user.schema';
import { Model } from 'mongoose';
import { ApiKey, ApiKeyNames } from 'src/apikey/schemas/apikey.schema';
import { firstValueFrom } from 'rxjs';
import { parseStringPromise } from 'xml2js';
import { ZendeskReservationsService } from './zendesk-reservation.service';
import { CancellationFeeOption } from './dto/get-quote.dto';
@Injectable()
export class ReservationModificationService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly httpService: HttpService,
    private readonly guestyService: GuestyService,
    private readonly zendeskReservationsService: ZendeskReservationsService,
    @InjectModel(User.name, 'listings')
    private readonly userModel: Model<User>,
    @InjectModel(ApiKey.name, 'listings')
    private readonly apikeyModel: Model<ApiKey>,
  ) {}

  async modifyReservation(dto: ModifyReservationDto, userEmail: string) {
    const {
      apiKeyId,
      reservation_id,
      multiunit_id,
      date_from: new_date_from,
      date_to: new_date_to,
      number_of_guests: new_num_guests,
      type,
      cost = 0,
      comments,
      confirmation_email = false,
      quote_type = 'current_rate',
      split_reservation = false,
      modification_affect_on_total,
      penalty_option,
      penalty_custom_amount,
      penalty_custom_percentage,
    } = dto;

    try {
      // Get current reservation info
      const res = await this.getReservationInfo(reservation_id);
      const user = await this.userModel
        .findOne({ email: userEmail })
        .select('-password');

      if (!res) {
        throw new Error(`Reservation ${reservation_id} not found`);
      }

      // Check if switching units
      const switching_units = multiunit_id && multiunit_id !== res.multiunit_id;

      // Get ResApaID if not available
      if (!res.res_apa_id) {
        const ru_res = await this.getRUReservation(reservation_id, apiKeyId);

        res.res_apa_id =
          ru_res.Pull_GetReservationByID_RS?.Reservation[0]?.StayInfos[0]?.StayInfo[0]?.ResapaID[0];
      }

      // Calculate length of stay changes
      const current_los = this.getDaysFrom(res.date_from, res.date_to);
      let ext_los = 0;
      let new_los = current_los;

      // Calculate date shift components
      let pre_extension_days = 0;
      let post_reduction_days = 0;
      let dates_changed = false;

      if (new_date_from && new_date_to) {
        new_los = this.getDaysFrom(new_date_from, new_date_to);
        ext_los = new_los - current_los;

        // Check if dates actually changed
        dates_changed =
          new_date_from !== res.date_from || new_date_to !== res.date_to;

        // Calculate pre-extension (if new start date is earlier)
        if (new_date_from < res.date_from) {
          pre_extension_days = this.getDaysFrom(new_date_from, res.date_from);
        }

        // Calculate post-reduction (if new end date is earlier)
        if (new_date_to < res.date_to) {
          post_reduction_days = this.getDaysFrom(new_date_to, res.date_to);
        }
      }

      // ========== VALIDATION: Custom Cost Direction ===========
      // Prevent staff from entering wrong sign for custom costs
      if (quote_type === 'custom' && cost !== 0) {
        const warnings: string[] = [];

        // Extension: cost cannot be negative
        if (type === 'extension' && cost < 0) {
          return {
            statusCode: 400,
            body: {
              message: `❌ Invalid custom cost for extension: Extensions cannot have negative costs. You entered ${cost}. Did you mean ${Math.abs(cost)}?`,
              breakdown: {},
            },
          };
        }

        // Modification with LOS decrease: cost should be negative or zero
        if (type === 'modification' && ext_los < 0 && cost > 0) {
          warnings.push(
            `⚠️ WARNING: Length of stay is DECREASING by ${Math.abs(ext_los)} nights, but you entered a POSITIVE custom cost of ${cost}. This means the guest will pay MORE despite staying FEWER nights. Did you mean -${cost} instead?`,
          );
        }

        // Modification with LOS increase: cost should be positive or zero
        if (type === 'modification' && ext_los > 0 && cost < 0) {
          warnings.push(
            `⚠️ WARNING: Length of stay is INCREASING by ${ext_los} nights, but you entered a NEGATIVE custom cost of ${cost}. This means the guest will get a refund despite staying MORE nights. Did you mean ${Math.abs(cost)} instead?`,
          );
        }

        // Validate against modification_affect_on_total if provided
        if (type === 'modification' && modification_affect_on_total) {
          const expectedDecrease = modification_affect_on_total
            .toLowerCase()
            .includes('decrease');
          const expectedIncrease = modification_affect_on_total
            .toLowerCase()
            .includes('increase');

          if (expectedDecrease && cost > 0) {
            warnings.push(
              `⚠️ PRICE EXPECTATION MISMATCH: You selected "price expected to decrease" but entered a positive cost of ${cost}. This will INCREASE the total price.`,
            );
          }

          if (expectedIncrease && cost < 0) {
            warnings.push(
              `⚠️ PRICE EXPECTATION MISMATCH: You selected "price expected to increase" but entered a negative cost of ${cost}. This will DECREASE the total price.`,
            );
          }
        }

        // If there are warnings, return them
        if (warnings.length > 0) {
          return {
            statusCode: 400,
            body: {
              message: warnings.join('\n\n'),
              breakdown: {
                current_los,
                new_los,
                ext_los,
                entered_cost: cost,
                type,
                modification_affect_on_total,
              },
            },
          };
        }
      }

      // Validation checks for Airbnb
      if (res.channel_name === 'Airbnb') {
        // For Airbnb, only allow multiunit_id modification, not date modifications
        if (new_date_from || new_date_to) {
          return {
            statusCode: 400,
            body: {
              message:
                'Date modifications are not allowed for Airbnb reservations',
              breakdown: {},
            },
          };
        }

        // If multiunit_id modification is requested
        if (multiunit_id && multiunit_id !== res.multiunit_id) {
          return await this.handleAirbnbMultiunitModification(
            dto,
            res,
            user,
            multiunit_id,
          );
        }

        // If no multiunit_id change, return error
        if (!multiunit_id || multiunit_id === res.multiunit_id) {
          return {
            statusCode: 400,
            body: {
              message: 'No valid modification requested for Airbnb reservation',
              breakdown: {},
            },
          };
        }
      }

      let overrideMessage = '';

      if (ext_los < 0 && quote_type !== 'current_rate') {
        overrideMessage = `Ignoring ${quote_type} and using current_rate because stay was reduced. `;
        overrideMessage += 'Length of stay is reduced, cost is negative.';
      }

      if (type === 'cancellation') {
        // Use enhanced cancellation logic
        const cancellationRequest = {
          reservation_id,
          cancellation_fee_option: (dto.cancellation_fee_option ||
            'Default policy') as CancellationFeeOption,
          custom_fee: dto.custom_fee || dto.manual_cancellation_fee,
          percentage: dto.percentage,
          confirmation_email,
          comments,
          apiKeyId,
        };

        return await this.zendeskReservationsService.processCancellationRequest(
          cancellationRequest,
          userEmail,
        );
      }

      // Handle split reservation
      if (split_reservation) {
        return await this.handleSplitReservation(dto, res, user);
      }

      if (type === 'extension' && (cost <= 0 || ext_los <= 0)) {
        return {
          statusCode: 400,
          body: {
            message: `${ext_los} days extension or ${cost} cost is not supported - for type extension`,
            breakdown: {},
          },
        };
      }

      // Updated logic for modifications: allow date shifts even when ext_los = 0
      if (type === 'modification' && ext_los > 0 && !dates_changed) {
        return {
          statusCode: 400,
          body: {
            message: `${ext_los} days modification or ${cost} cost is not supported for type - modification`,
            breakdown: {},
          },
        };
      }

      // For modifications, check if there are any meaningful changes
      const property_changed =
        multiunit_id && multiunit_id !== res.multiunit_id;
      const cost_provided = cost !== undefined && cost !== 0;
      const guests_changed =
        new_num_guests && new_num_guests !== parseInt(res.number_of_guests);

      if (
        type === 'modification' &&
        !dates_changed &&
        ext_los === 0 &&
        !property_changed &&
        !cost_provided &&
        !guests_changed
      ) {
        return {
          statusCode: 400,
          body: {
            message: `No changes detected - modification requires at least one change (dates, property, cost, or guests)`,
            breakdown: {},
          },
        };
      }

      // Handle modification/extension
      const client_price_new = res.client_price + cost;

      // Check if reservation is past or cancelled - update DB directly, skip RU
      const isPastReservation = new Date(res.date_to) < new Date();
      const isCancelled = res.reservation_status?.toLowerCase() === 'cancelled';

      let statusCode = 400;
      let message = 'Unknown error';
      let response: any;

      if (isPastReservation || isCancelled) {
        // Direct DB update for past/cancelled reservations
        await this.updateReservationDirectly({
          reservation_id,
          chargeable_price: client_price_new,
          date_from: new_date_from,
          date_to: new_date_to,
          multiunit_id,
          number_of_guests: new_num_guests,
        });
        statusCode = 200;
        const note = isPastReservation
          ? '(Past reservation - DB updated directly)'
          : '(Cancelled - DB updated directly)';
        message = `Chargeable price updated to ${client_price_new}. ${note}`;
      } else {
        // Normal flow: call RU API
        response = await this.modifyStayInRentalsUnited({
          apiKeyId,
          comments,
          reservation_id,
          current: {
            property_id: res.multiunit_id,
            date_from: res.date_from,
            date_to: res.date_to,
            res_apa_id: res.res_apa_id,
          },
          modify: {
            property_id: multiunit_id || res.multiunit_id,
            date_from: new_date_from || res.date_from,
            date_to: new_date_to || res.date_to,
            client_price: client_price_new,
            number_of_guests: new_num_guests || res.number_of_guests,
          },
        });
        console.log('response', response?.Push_ModifyStay_RS?.Status?.[0]);
        if (response?.Push_ModifyStay_RS?.Status?.[0]?.['_'] === 'Success') {
          statusCode = 200;

          // Create a more descriptive message based on what actually changed
          if (dates_changed && ext_los === 0) {
            message = `Dates shifted from ${res.date_from} - ${res.date_to} to ${new_date_from} - ${new_date_to}. Cost changed to ${client_price_new}. success`;
          } else if (ext_los > 0) {
            message = `Stay extended by ${ext_los} days. Cost changed to ${client_price_new}. success`;
          } else if (ext_los < 0) {
            message = `Stay shortened by ${Math.abs(ext_los)} days. Cost changed to ${client_price_new}. success`;
          } else if (property_changed && cost_provided) {
            message = `Property changed from ${res.multiunit_id} to ${multiunit_id}. Cost changed to ${client_price_new}. success`;
          } else if (property_changed) {
            message = `Property changed from ${res.multiunit_id} to ${multiunit_id}. Total cost: ${client_price_new}. success`;
          } else if (cost_provided) {
            message = `Cost adjustment applied. New total cost: ${client_price_new}. success`;
          } else if (guests_changed) {
            message = `Number of guests changed from ${res.number_of_guests} to ${new_num_guests}. Cost changed to ${client_price_new}. success`;
          } else {
            message = `Modification completed. Cost changed to ${client_price_new}. success`;
          }

          // Database will be updated by RU webhook automatically
        } else {
          message =
            response?.Push_ModifyStay_RS?.Status?.[0]?.['_'] || 'API error';
        }
      }

      const breakdown = {
        old_date_from: res.date_from,
        old_date_to: res.date_to,
        new_date_from: new_date_from || res.date_from,
        new_date_to: new_date_to || res.date_to,
        old_property_id: res.multiunit_id,
        new_property_id: multiunit_id || res.multiunit_id,
        old_client_price: res.client_price,
        new_client_price: client_price_new,
        change_in_price: cost,
        changed_los: ext_los,
        new_nightly_rate: new_los > 0 ? client_price_new / new_los : 0,
        old_nightly_rate: current_los > 0 ? res.client_price / current_los : 0,
        extension_nightly_rate: ext_los > 0 ? cost / ext_los : 0,
        pre_extension_days: pre_extension_days,
        post_reduction_days: post_reduction_days,
        dates_changed: dates_changed,
        is_date_shift: dates_changed && ext_los === 0,
        property_changed: property_changed,
        cost_provided: cost_provided,
        guests_changed: guests_changed,
        modification_type: property_changed
          ? 'property_change'
          : dates_changed
            ? 'date_change'
            : cost_provided
              ? 'cost_adjustment'
              : guests_changed
                ? 'guest_change'
                : 'general_modification',
        status_code: statusCode,
        // AUDIT TRAIL: Track all settings and preferences used
        audit_settings: {
          penalty_option: penalty_option || null,
          penalty_custom_amount: penalty_custom_amount || null,
          penalty_custom_percentage: penalty_custom_percentage || null,
          modification_affect_on_total: modification_affect_on_total || null,
          waive_cancellation_fee: dto.waive_cancellation_fee || false,
          cancellation_fee_option: dto.cancellation_fee_option || null,
          custom_fee: dto.custom_fee || null,
          manual_cancellation_fee: dto.manual_cancellation_fee || null,
          percentage: dto.percentage || null,
          custom_cost_entered: cost !== 0 ? cost : null,
          quote_type: quote_type,
          user_email: userEmail,
          user_id: user?._id?.toString() || null,
          user_name: user?.username || null,
          modification_timestamp: new Date().toISOString(),
        },
      };
      // Log the modification with full audit trail
      await this.logReservationModification(
        reservation_id,
        type,
        breakdown,
        comments,
        user,
      );

      // Send confirmation email if successful and requested
      if (statusCode === 200 && confirmation_email) {
        // Update reservation data for email
        const updatedRes = {
          ...res,
          date_from: new_date_from || res.date_from,
          date_to: new_date_to || res.date_to,
          client_price: client_price_new,
        };

        const template_id = type === 'extension' ? 20 : 23;
        await this.sendTemplateEmail(updatedRes, template_id);
      }

      let userMessage = overrideMessage;
      // “no-change but cost changed”
      if (ext_los === 0 && cost > 0) {
        const noChangeMsg = switching_units
          ? `Stay length was not changed but the change in property caused a cost of ${cost}.`
          : `Stay length was not changed but the cost was changed to ${cost}.\n`;
        userMessage += noChangeMsg;
      }

      // if nothing custom, fall back to the API response message
      const finalMessage = `${userMessage} ${message}`;

      return {
        statusCode,
        body: {
          message: finalMessage,
          breakdown,
        },
      };
    } catch (error) {
      throw new HttpException(
        `Failed to modify reservation: ${error.message}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  /**
   * Handle Airbnb multiunit ID modification
   */
  private async handleAirbnbMultiunitModification(
    dto: ModifyReservationDto,
    res: any,
    user: any,
    newMultiunitId: string,
  ) {
    const {
      apiKeyId,
      reservation_id,
      comments,
      confirmation_email = false,
    } = dto;

    console.log(
      `Starting Airbnb multiunit modification for reservation: ${reservation_id}`,
    );
    console.log(
      `Changing multiunit_id from ${res.multiunit_id} to ${newMultiunitId}`,
    );

    try {
      // Check if booked_as_multiunit_id is already set
      if (res.booked_as_multiunit_id) {
        return {
          statusCode: 400,
          body: {
            message:
              'Cannot modify multiunit_id: booked_as_multiunit_id is already set for this reservation',
            breakdown: {
              current_multiunit_id: res.multiunit_id,
              booked_as_multiunit_id: res.booked_as_multiunit_id,
              requested_multiunit_id: newMultiunitId,
            },
          },
        };
      }

      // Update booked_as_multiunit_id and auto_switch_ru_back before modification
      console.log(
        `Setting booked_as_multiunit_id to ${res.multiunit_id} and auto_switch_ru_back to true`,
      );
      await this.dataSource.query(
        `UPDATE reservations 
         SET booked_as_multiunit_id = ?, auto_switch_ru_back = ? 
         WHERE reservation_id = ?`,
        [res.multiunit_id, 1, reservation_id],
      );

      // Log the pre-modification database update
      await this.logReservationModification(
        reservation_id,
        'airbnb_multiunit_pre_modification',
        {
          original_multiunit_id: res.multiunit_id,
          new_multiunit_id: newMultiunitId,
          booked_as_multiunit_id: res.multiunit_id,
          auto_switch_ru_back: true,
        },
        `Pre-modification: Set booked_as_multiunit_id and auto_switch_ru_back for Airbnb reservation`,
        user,
      );

      // Proceed with the modification in Rentals United
      const response = await this.modifyStayInRentalsUnited({
        apiKeyId,
        comments,
        reservation_id,
        current: {
          property_id: res.multiunit_id,
          date_from: res.date_from,
          date_to: res.date_to,
          res_apa_id: res.res_apa_id,
        },
        modify: {
          property_id: newMultiunitId,
          date_from: res.date_from, // Keep same dates
          date_to: res.date_to, // Keep same dates
          client_price: res.client_price, // Keep same price
          number_of_guests: res.number_of_guests, // Keep same guests
        },
      });

      let statusCode = 400;
      let message = 'Unknown error';

      if (response?.Push_ModifyStay_RS?.Status?.[0]?.['_'] === 'Success') {
        statusCode = 200;
        message = 'success';

        // Database will be updated by RU webhook automatically
        console.log(
          `Property switched to ${newMultiunitId} - webhook will update database`,
        );

        // Log the successful modification
        await this.logReservationModification(
          reservation_id,
          'airbnb_multiunit_modification_success',
          {
            old_multiunit_id: res.multiunit_id,
            new_multiunit_id: newMultiunitId,
            booked_as_multiunit_id: res.multiunit_id,
            auto_switch_ru_back: true,
            rentals_united_response:
              response?.Push_ModifyStay_RS?.Status?.[0]?.['_'],
          },
          `Successfully modified Airbnb reservation multiunit_id`,
          user,
        );
      } else {
        message =
          response?.Push_ModifyStay_RS?.Status?.[0]?.['_'] || 'API error';

        // Log the failed modification
        await this.logReservationModification(
          reservation_id,
          'airbnb_multiunit_modification_failed',
          {
            old_multiunit_id: res.multiunit_id,
            new_multiunit_id: newMultiunitId,
            error_message: message,
            rentals_united_response: response,
          },
          `Failed to modify Airbnb reservation multiunit_id: ${message}`,
          user,
        );
      }

      const breakdown = {
        old_multiunit_id: res.multiunit_id,
        new_multiunit_id: newMultiunitId,
        booked_as_multiunit_id: res.multiunit_id,
        auto_switch_ru_back: true,
        date_from: res.date_from,
        date_to: res.date_to,
        client_price: res.client_price,
        number_of_guests: res.number_of_guests,
        status_code: statusCode,
      };

      // Send confirmation email if successful and requested
      if (statusCode === 200 && confirmation_email) {
        const updatedRes = {
          ...res,
          multiunit_id: newMultiunitId,
        };

        // Log email sending
        await this.logReservationModification(
          reservation_id,
          'airbnb_multiunit_modification_email',
          {
            reservation_id: reservation_id,
            recipient_email: res.email,
            template_id: 23, // modification template
            multiunit_change: {
              from: res.multiunit_id,
              to: newMultiunitId,
            },
          },
          `Sending confirmation email for Airbnb multiunit modification`,
          user,
        );

        const template_id = 23; // modification template
        await this.sendTemplateEmail(updatedRes, template_id);
      }

      return {
        statusCode,
        body: {
          message,
          breakdown,
        },
      };
    } catch (error) {
      // Log the error
      await this.logReservationModification(
        reservation_id,
        'airbnb_multiunit_modification_error',
        {
          old_multiunit_id: res.multiunit_id,
          new_multiunit_id: newMultiunitId,
          error_message: error.message,
          error_stack: error.stack,
        },
        `Error during Airbnb multiunit modification: ${error.message}`,
        user,
      );

      throw new HttpException(
        `Failed to modify Airbnb reservation multiunit_id: ${error.message}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  /**
   * Handle split reservation
   */
  private async handleSplitReservation(
    dto: ModifyReservationDto,
    originalRes: any,
    user: any,
  ) {
    const {
      apiKeyId,
      reservation_id,
      split_date,
      overlap_days = 1,
      date_from,
      date_to,
      second_date_from,
      second_date_to,
      comments,
      confirmation_email = false,
    } = dto;

    console.log(
      `Starting split reservation process for reservation: ${reservation_id}`,
    );
    console.log(`Split parameters:`, {
      date_from: date_from || 'use original check-in',
      date_to: date_to || 'auto-calculate',
      second_date_from: second_date_from || 'required',
      second_date_to: second_date_to || 'required',
      overlap_days,
      confirmation_email,
      user_email: user?.email || 'system',
    });

    console.log(`Original reservation details:`, {
      id: reservation_id,
      date_from: originalRes.date_from,
      date_to: originalRes.date_to,
      client_price: originalRes.client_price,
      multiunit_id: originalRes.multiunit_id,
    });

    // Log the start of split process to database
    await this.logReservationModification(
      reservation_id,
      'reservation_split_started',
      {
        split_parameters: {
          date_from: date_from || 'use original check-in',
          date_to: date_to || 'auto-calculate',
          second_date_from: second_date_from || 'required',
          second_date_to: second_date_to || 'required',
          overlap_days,
          confirmation_email,
        },
        original_reservation: {
          id: reservation_id,
          date_from: originalRes.date_from,
          date_to: originalRes.date_to,
          client_price: originalRes.client_price,
          multiunit_id: originalRes.multiunit_id,
        },
      },
      comments,
      user,
    );

    try {
      const originalDateFrom = new Date(originalRes.date_from);
      const originalDateTo = new Date(originalRes.date_to);

      // Require both second reservation dates
      if (!second_date_from || !second_date_to) {
        throw new Error(
          'Both second_date_from and second_date_to must be provided for split reservation',
        );
      }

      // Set first reservation dates (use provided or defaults)
      const firstResDateFrom = date_from || originalRes.date_from;
      let firstResDateTo: string;

      if (date_to) {
        firstResDateTo = date_to;
      } else {
        // Calculate first reservation end date based on second reservation start and overlap
        const secondStartDate = new Date(second_date_from);
        firstResDateTo = new Date(
          secondStartDate.getTime() - (overlap_days - 1) * 24 * 60 * 60 * 1000,
        )
          .toISOString()
          .split('T')[0];
      }

      const secondResDateFrom = second_date_from;
      const secondResDateTo = second_date_to;

      // Validate all dates are within original reservation period
      const firstDateFromObj = new Date(firstResDateFrom);
      const firstDateToObj = new Date(firstResDateTo);
      const secondDateFromObj = new Date(second_date_from);
      const secondDateToObj = new Date(second_date_to);

      // First reservation validation
      if (
        firstDateFromObj < originalDateFrom ||
        firstDateFromObj >= originalDateTo
      ) {
        throw new Error(
          'date_from must be within the original reservation period',
        );
      }

      if (
        firstDateToObj <= originalDateFrom ||
        firstDateToObj > originalDateTo
      ) {
        throw new Error(
          'date_to must be within the original reservation period',
        );
      }

      if (firstDateFromObj >= firstDateToObj) {
        throw new Error('date_from must be before date_to');
      }

      // Second reservation validation
      if (
        secondDateFromObj <= originalDateFrom ||
        secondDateFromObj >= originalDateTo
      ) {
        throw new Error(
          'second_date_from must be between the original check-in and check-out dates',
        );
      }

      if (
        secondDateToObj <= originalDateFrom ||
        secondDateToObj > originalDateTo
      ) {
        throw new Error(
          'second_date_to must be between the original check-in and check-out dates (inclusive)',
        );
      }

      if (secondDateFromObj >= secondDateToObj) {
        throw new Error('second_date_from must be before second_date_to');
      }

      // Allow overlaps for split reservations - this is intentional for the same guest
      // No strict validation needed as overlaps are expected and handled in pricing

      // Generate a new reservation ID for the second part
      let newReservationId = '';

      // Calculate nights correctly (checkout date is never included)
      const originalLos = this.calculateNights(
        originalRes.date_from,
        originalRes.date_to,
      );
      const firstResLos = this.calculateNights(
        firstResDateFrom,
        firstResDateTo,
      );
      const secondResLos = this.calculateNights(
        secondResDateFrom,
        secondResDateTo,
      );

      console.log('Night calculations:', {
        original: {
          from: originalRes.date_from,
          to: originalRes.date_to,
          nights: originalLos,
        },
        first: {
          from: firstResDateFrom,
          to: firstResDateTo,
          nights: firstResLos,
        },
        second: {
          from: secondResDateFrom,
          to: secondResDateTo,
          nights: secondResLos,
        },
        totalNights: firstResLos + secondResLos,
        originalPrice: originalRes.client_price,
      });

      // Calculate total combined nights (the denominator for proportional pricing)
      const totalCombinedNights = firstResLos + secondResLos;

      // Calculate proportional prices based on combined total nights
      const firstResPrice = Math.round(
        (originalRes.client_price * firstResLos) / totalCombinedNights,
      );
      const secondResPrice = Math.round(
        (originalRes.client_price * secondResLos) / totalCombinedNights,
      );

      console.log('Price calculations:', {
        originalPrice: originalRes.client_price,
        totalCombinedNights,
        firstResLos,
        secondResLos,
        firstResPrice,
        secondResPrice,
        firstResProportion: `${firstResLos}/${totalCombinedNights}`,
        secondResProportion: `${secondResLos}/${totalCombinedNights}`,
        priceSum: firstResPrice + secondResPrice,
        originalDates: `${originalRes.date_from} to ${originalRes.date_to}`,
      });

      // Validate that prices are positive
      if (firstResPrice <= 0 || secondResPrice <= 0) {
        throw new Error(
          'Invalid price calculation: both reservation parts must have positive prices',
        );
      }

      // Step 1: Get current reservation data from Rentals United API to ensure exact date matching
      console.log(
        'Fetching current reservation data from Rentals United API...',
      );
      const ruReservationData = await this.getRUReservation(
        reservation_id,
        apiKeyId,
      );
      const stayInfo =
        ruReservationData?.Pull_GetReservationByID_RS?.Reservation?.[0]
          ?.StayInfos?.[0]?.StayInfo?.[0];

      if (!stayInfo) {
        throw new Error(
          'Failed to retrieve current reservation data from Rentals United API',
        );
      }

      const ruDateFrom = stayInfo.DateFrom?.[0];
      const ruDateTo = stayInfo.DateTo?.[0];
      const ruPropertyId = stayInfo.PropertyID?.[0];
      const ruResApaId = stayInfo.ResapaID?.[0];

      console.log('Current reservation data from Rentals United:', {
        dateFrom: ruDateFrom,
        dateTo: ruDateTo,
        propertyId: ruPropertyId,
        resApaId: ruResApaId,
      });

      // Step 2: First modify the original reservation to end at the first part's end date
      // This frees up the dates for the second reservation
      const modifyFirstResNights = this.calculateNights(
        firstResDateFrom,
        firstResDateTo,
      );
      console.log('Attempting to modify first reservation with params:', {
        reservation_id,
        current: {
          property_id: ruPropertyId,
          date_from: ruDateFrom,
          date_to: ruDateTo,
          res_apa_id: ruResApaId,
        },
        modify: {
          property_id: ruPropertyId,
          date_from: firstResDateFrom,
          date_to: firstResDateTo,
          client_price: firstResPrice,
          number_of_guests: originalRes.number_of_guests,
          nights: modifyFirstResNights,
        },
      });

      let firstModifyResponse;
      try {
        // Use exact dates from Rentals United API
        firstModifyResponse = await this.modifyStayInRentalsUnited({
          apiKeyId,
          comments: `Split reservation - First part: ${comments || ''}`,
          reservation_id,
          current: {
            property_id: ruPropertyId,
            date_from: ruDateFrom,
            date_to: ruDateTo,
            res_apa_id: ruResApaId,
          },
          modify: {
            property_id: ruPropertyId,
            date_from: firstResDateFrom,
            date_to: firstResDateTo,
            client_price: firstResPrice,
            number_of_guests: originalRes.number_of_guests,
          },
        });
      } catch (apiError) {
        console.error(
          'API call failed for first reservation modification:',
          apiError,
        );
        throw new Error(
          `API call failed for first reservation modification: ${apiError.message}`,
        );
      }

      if (!firstModifyResponse) {
        throw new Error(
          'Failed to modify first reservation: No response received from Rentals United API',
        );
      }

      // Log the full response for debugging
      console.log(
        'First modification response:',
        JSON.stringify(firstModifyResponse, null, 2),
      );

      if (
        firstModifyResponse?.Push_ModifyStay_RS?.Status?.[0]?.['_'] !==
        'Success'
      ) {
        const errorMessage =
          firstModifyResponse?.Push_ModifyStay_RS?.Errors?.[0]?.Error?.[0]?.[
            '_'
          ] || 'Unknown error';

        await this.logReservationModification(
          reservation_id,
          'reservation_split_first_modification_failed',
          {
            error: errorMessage,
            response: firstModifyResponse,
            attempted_modification: {
              date_from: firstResDateFrom,
              date_to: firstResDateTo,
              client_price: firstResPrice,
            },
          },
          `First reservation modification failed: ${errorMessage}`,
          user,
        );

        throw new Error(
          `Failed to modify first reservation: ${errorMessage}. Full response logged for debugging.`,
        );
      }

      console.log(`First reservation modified successfully`);

      // Step 3: Now create the second reservation (dates should be available now)
      // Calculate the actual start date for the second reservation to avoid overlap
      const actualSecondStartDate = new Date(firstResDateTo);
      const actualSecondStartDateStr = actualSecondStartDate
        .toISOString()
        .split('T')[0];

      console.log(
        `Creating second reservation from ${actualSecondStartDateStr} to ${secondResDateTo} (after first modification)`,
      );

      try {
        const createReservationDto = {
          apiKeyId,
          propertyId: originalRes.multiunit_id,
          dateFrom: actualSecondStartDateStr,
          dateTo: secondResDateTo,
          clientPrice: secondResPrice,
          numberOfGuests: originalRes.number_of_guests,
          name: originalRes.name || 'Guest',
          surname: originalRes.surname || 'Name',
          email: originalRes.email || 'guest@example.com',
          phone: originalRes.phone || '',
          comments: `Split reservation - Second part: ${comments || ''}`,
        };

        console.log('Creating second reservation with payload:', {
          propertyId: originalRes.multiunit_id,
          dateFrom: actualSecondStartDateStr,
          dateTo: secondResDateTo,
          clientPrice: secondResPrice,
          numberOfGuests: originalRes.number_of_guests,
          nights: this.calculateNights(
            actualSecondStartDateStr,
            secondResDateTo,
          ),
        });

        // For split reservations, create with proportional pricing directly (no automatic price adjustments)
        const ruReservationId =
          await this.createRentalsUnitedReservationWithFixedPrice(
            createReservationDto,
          );

        if (ruReservationId) {
          // Update our local reservation ID with the one from Rentals United
          newReservationId = ruReservationId;
          console.log(
            `Second reservation created successfully in Rentals United with ID: ${ruReservationId}`,
          );

          // Note: For split reservations, we maintain proportional pricing regardless of
          // Rentals United's pricing suggestions to ensure fair price distribution.
          // Minimum stay validation is also handled to ensure reservation can be created.

          // Log successful creation to database
          await this.logReservationModification(
            reservation_id,
            'reservation_split_second_created',
            {
              new_reservation_id: ruReservationId,
              original_reservation_id: reservation_id,
              second_reservation_details: {
                date_from: actualSecondStartDateStr,
                date_to: secondResDateTo,
                client_price: secondResPrice,
                proportional_pricing_maintained: true,
                property_id: originalRes.multiunit_id,
              },
              pricing_note:
                'Proportional pricing maintained for split reservation',
            },
            `Second reservation created in Rentals United: ${ruReservationId}`,
            user,
          );
        } else {
          throw new Error('Failed to get reservation ID from Rentals United');
        }
      } catch (error) {
        console.error(
          `Failed to create second reservation in Rentals United:`,
          error.message,
        );
        throw new Error(
          `Failed to create second reservation: ${error.message}`,
        );
      }

      // Step 3: Continue with database updates and logging

      // Step 4: Database will be updated by RU webhook automatically
      console.log(
        `Split reservation completed - webhook will update database for both reservations`,
      );

      // Log database update for original reservation
      await this.logReservationModification(
        reservation_id,
        'reservation_split_original_updated',
        {
          original_reservation_id: reservation_id,
          updated_fields: {
            date_from: firstResDateFrom,
            date_to: firstResDateTo,
            client_price: firstResPrice,
          },
          previous_values: {
            date_from: originalRes.date_from,
            date_to: originalRes.date_to,
            client_price: originalRes.client_price,
          },
        },
        `Original reservation updated in database`,
        user,
      );

      // Insert the new reservation into database
      console.log(
        `Inserting new reservation ${newReservationId} into database`,
      );
      // await this.insertNewReservationToDatabase({
      //   reservation_id: newReservationId,
      //   multiunit_id: originalRes.multiunit_id,
      //   property_id: originalRes.property_id,
      //   date_from: secondResDateFrom,
      //   date_to: secondResDateTo,
      //   client_price: secondResPrice,
      //   number_of_guests: originalRes.number_of_guests,
      //   channel_name: originalRes.channel_name,
      //   name: originalRes.name,
      //   surname: originalRes.surname,
      //   email: originalRes.email,
      //   phone: originalRes.phone,
      //   already_paid: 0, // New reservation starts with 0 paid
      // });

      // Log database insertion for new reservation
      await this.logReservationModification(
        newReservationId,
        'reservation_split_new_inserted',
        {
          new_reservation_id: newReservationId,
          parent_reservation_id: reservation_id,
          reservation_details: {
            multiunit_id: originalRes.multiunit_id,
            date_from: secondResDateFrom,
            date_to: secondResDateTo,
            client_price: secondResPrice,
            number_of_guests: originalRes.number_of_guests,
          },
        },
        `New reservation inserted into database`,
        user,
      );

      const breakdown = {
        original_reservation_id: reservation_id,
        new_reservation_id: newReservationId,
        original_date_from: originalRes.date_from,
        original_date_to: originalRes.date_to,
        split_date: second_date_from,
        overlap_days: overlap_days,
        first_res_date_from: firstResDateFrom,
        first_res_date_to: firstResDateTo,
        first_res_price: firstResPrice,
        second_res_date_from: secondResDateFrom,
        second_res_date_to: secondResDateTo,
        second_res_price: secondResPrice,
        original_price: originalRes.client_price,
        total_new_price: firstResPrice + secondResPrice,
        status_code: 200,
      };

      // Log the split operation
      const splitDetails = {
        original_reservation: {
          id: reservation_id,
          original_date_from: originalRes.date_from,
          original_date_to: originalRes.date_to,
          new_date_from: firstResDateFrom,
          new_date_to: firstResDateTo,
          original_price: originalRes.client_price,
          new_price: firstResPrice,
        },
        new_reservation: {
          id: newReservationId,
          date_from: secondResDateFrom,
          date_to: secondResDateTo,
          price: secondResPrice,
        },
        split_date: second_date_from,
        overlap_days: overlap_days,
      };

      await this.logSplitReservation(
        reservation_id,
        newReservationId,
        splitDetails,
        comments,
        user,
      );
      await this.logReservationModification(
        reservation_id,
        'reservation_split',
        breakdown,
        comments,
        user,
      );

      console.log(`Split reservation completed successfully:`);
      console.log(
        `- Original reservation ${reservation_id} modified to end on ${firstResDateTo}`,
      );
      console.log(
        `- New reservation ${newReservationId} created from ${secondResDateFrom} to ${secondResDateTo}`,
      );
      console.log(
        `- Price split: ${firstResPrice} + ${secondResPrice} = ${originalRes.client_price}`,
      );

      // Send confirmation emails if requested
      if (confirmation_email) {
        console.log('Sending confirmation emails for split reservations');

        const firstResData = {
          ...originalRes,
          date_from: originalRes.date_from,
          date_to: firstResDateTo,
          client_price: firstResPrice,
        };

        const secondResData = {
          ...originalRes,
          reservation_id: newReservationId,
          date_from: secondResDateFrom,
          date_to: secondResDateTo,
          client_price: secondResPrice,
        };

        await this.sendTemplateEmail(firstResData, 23); // Modification template
        await this.sendTemplateEmail(secondResData, 20); // Extension/new reservation template

        console.log('Confirmation emails sent successfully');

        // Log email sending to database
        await this.logReservationModification(
          reservation_id,
          'reservation_split_emails_sent',
          {
            original_reservation_id: reservation_id,
            new_reservation_id: newReservationId,
            email_details: {
              recipient_email: originalRes.email,
              first_reservation_template: 23,
              second_reservation_template: 20,
              sent_at: new Date().toISOString(),
            },
          },
          `Confirmation emails sent for split reservations`,
          user,
        );
      }

      return {
        statusCode: 200,
        body: {
          message: 'Reservation split successfully',
          breakdown,
        },
      };
    } catch (error) {
      throw new HttpException(
        `Failed to split reservation: ${error.message}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  /**
   * Handle reservation cancellation
   */
  // private async handleCancellation(
  //   reservation_id: string,
  //   res: any,
  //   cancellation_fee: number,
  //   confirmation_email: boolean,
  //   apiKeyId?: string,
  //   comments?: string,
  //   user?: any,
  // ) {
  //   try {
  //     const response = await this.cancelReservationInRentalsUnited(
  //       reservation_id,
  //       apiKeyId,
  //     );

  //     let statusCode = 400;
  //     let message = 'Unknown error';
  //     if (
  //       response?.Push_CancelReservation_RS?.Status?.[0]?.['_'] === 'Success'
  //     ) {
  //       statusCode = 200;
  //       message = 'success';
  //     } else {
  //       message =
  //         response?.Push_CancelReservation_RS?.Status?.[0]?.['_'] ||
  //         'Cancellation failed';
  //     }

  //     const breakdown = {
  //       status_code: statusCode,
  //       message,
  //       cancellation_fee: cancellation_fee,
  //       original_client_price: res.client_price,
  //     };

  //     // Update cancellation fee in database
  //     await this.updateCancellationFee(reservation_id, cancellation_fee);

  //     // Log the cancellation
  //     await this.logReservationModification(
  //       reservation_id,
  //       'reservation_cancellation',
  //       breakdown,
  //       comments,
  //       user,
  //     );
  //     const updatedReservation = await this.dataSource.query(
  //       'SELECT * FROM reservations WHERE reservation_id = ?',
  //       [reservation_id],
  //     );
  //     if (updatedReservation[0].linked_block_id_start) {
  //       await this.dataSource.query(
  //         `UPDATE reservations SET reservation_status = 'cancelled' WHERE reservation_id = ?`,
  //         [updatedReservation[0].linked_block_id_start],
  //       );

  //       await this.callHyatusSyncingWebhook(reservation_id);
  //     }

  //     if (updatedReservation[0].linked_block_id_end) {
  //       await this.dataSource.query(
  //         `UPDATE reservations SET reservation_status = 'cancelled' WHERE reservation_id = ?`,
  //         [updatedReservation[0].linked_block_id_end],
  //       );

  //       await this.callHyatusSyncingWebhook(reservation_id);
  //     }

  //     // Send confirmation email if successful and requested
  //     if (statusCode === 200 && confirmation_email) {
  //       const template_id = 9;
  //       await this.sendTemplateEmail(res, template_id);
  //     }

  //     return {
  //       statusCode,
  //       body: {
  //         message,
  //         breakdown,
  //       },
  //     };
  //   } catch (error) {
  //     throw new Error(`Cancellation failed: ${error.message}`);
  //   }
  // }

  /**
   * Modify stay in Rentals United API with minimum stay validation
   */
  private async modifyStayInRentalsUnited(params: {
    comments: string;
    apiKeyId?: string;
    reservation_id: string;
    current: {
      property_id: string;
      date_from: string;
      date_to: string;
      res_apa_id: string;
    };
    modify: {
      property_id: string;
      date_from: string;
      date_to: string;
      client_price: number;
      number_of_guests: number;
    };
  }) {
    let username: string;
    let password: string;

    if (params.apiKeyId) {
      // Use API key credentials
      const credentials = await this.getRentalsUnitedCredentials(
        params.apiKeyId,
      );
      username = credentials.username;
      password = credentials.password;
    }

    // Ensure dates are in YYYY-MM-DD format (avoid timezone issues)
    const formatDate = (dateStr: string) => {
      // If already in YYYY-MM-DD format, return as is
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        return dateStr;
      }
      // Parse date string directly to avoid timezone conversion
      const parts = dateStr.split('-');
      if (parts.length === 3) {
        return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
      }
      // Fallback to original method but use UTC to avoid timezone issues
      const date = new Date(dateStr + 'T00:00:00.000Z');
      const year = date.getUTCFullYear();
      const month = String(date.getUTCMonth() + 1).padStart(2, '0');
      const day = String(date.getUTCDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    const currentDateFrom = formatDate(params.current.date_from);
    const currentDateTo = formatDate(params.current.date_to);
    const modifyDateFrom = formatDate(params.modify.date_from);
    const modifyDateTo = formatDate(params.modify.date_to);

    const xmlPayload = `
      <Push_ModifyStay_RQ>
        <Authentication>
          <UserName>${username}</UserName>
          <Password>${password}</Password>
        </Authentication>
        <ReservationID>${params.reservation_id}</ReservationID>
        <Current>
          <PropertyID>${params.current.property_id}</PropertyID>
          <DateFrom>${currentDateFrom}</DateFrom>
          <DateTo>${currentDateTo}</DateTo>
          <ResApaID>${params.current.res_apa_id}</ResApaID>
        </Current>
        <Modify>
          <PropertyID>${params.modify.property_id}</PropertyID>
          <DateFrom>${modifyDateFrom}</DateFrom>
          <DateTo>${modifyDateTo}</DateTo>
          <ClientPrice>${params.modify.client_price}</ClientPrice>
          <NumberOfGuests>${params.modify.number_of_guests}</NumberOfGuests>
        </Modify>
        <AllowOverbooking>false</AllowOverbooking>
        <UseCurrentPrice>false</UseCurrentPrice>
        <QuoteModeId>2</QuoteModeId>
      </Push_ModifyStay_RQ>
    `;

    console.log(
      'Modification XML payload being sent to Rentals United:',
      xmlPayload,
    );

    const url = 'https://rm.rentalsunited.com/api/Handler.ashx';
    const headers = {
      'Content-Type': 'application/xml',
      'Cache-control': 'no-cache',
    };

    try {
      const response = await firstValueFrom(
        this.httpService.post(url, xmlPayload, { headers }),
      );

      const parsedResponse = await parseStringPromise(response.data);

      // Check if response indicates no availability (Status ID = '1')
      if (parsedResponse?.Push_ModifyStay_RS?.Status?.[0]?.['@']?.ID === '1') {
        console.log(
          'Reservation creation failed due to minimum stay requirements, attempting to handle...',
        );

        // Handle minimum stay validation and retry
        return await this.handleMinimumStayValidation(
          params,
          username,
          password,
          parsedResponse,
        );
      }

      return parsedResponse;
    } catch (error) {
      throw new Error(`Rentals United API error: ${error.message}`);
    }
  }

  /**
   * Handle minimum stay validation when reservation creation fails
   */
  private async handleMinimumStayValidation(
    params: {
      comments: string;
      apiKeyId?: string;
      reservation_id: string;
      current: {
        property_id: string;
        date_from: string;
        date_to: string;
        res_apa_id: string;
      };
      modify: {
        property_id: string;
        date_from: string;
        date_to: string;
        client_price: number;
        number_of_guests: number;
      };
    },
    username: string,
    password: string,
    originalResponse: any,
  ) {
    try {
      // Calculate the length of the attempted reservation
      const dateFrom = new Date(params.modify.date_from);
      const dateTo = new Date(params.modify.date_to);
      const reservationLength = Math.ceil(
        (dateTo.getTime() - dateFrom.getTime()) / (1000 * 60 * 60 * 24),
      );

      console.log(`Reservation length: ${reservationLength} days`);

      // Get current minimum stay from Kamrul's calendar endpoint
      const currentMinStay = await this.getCurrentMinimumStay(
        params.modify.property_id,
        params.modify.date_from,
        params.modify.date_to,
      );

      console.log(`Current minimum stay: ${currentMinStay}`);

      // Check if minimum stay is less than the reservation length
      if (currentMinStay && currentMinStay < reservationLength) {
        console.log(
          `Minimum stay (${currentMinStay}) is less than reservation length (${reservationLength}), updating temporarily...`,
        );

        // Update minimum stay to match reservation length
        await this.updateMinimumStay(
          params.modify.property_id,
          params.modify.date_from,
          params.modify.date_to,
          reservationLength,
          username,
          password,
        );

        // Retry the reservation creation
        const retryResponse = await this.retryReservationModification(
          params,
          username,
          password,
        );

        // Revert minimum stay back to original value
        await this.updateMinimumStay(
          params.modify.property_id,
          params.modify.date_from,
          params.modify.date_to,
          currentMinStay,
          username,
          password,
        );

        return retryResponse;
      } else {
        console.log(
          `Minimum stay validation failed: currentMinStay=${currentMinStay}, reservationLength=${reservationLength}`,
        );
        return originalResponse;
      }
    } catch (error) {
      console.error('Error in minimum stay validation:', error);
      return originalResponse;
    }
  }

  /**
   * Update reservation directly in database (for past or cancelled reservations)
   */
  private async updateReservationDirectly(params: {
    reservation_id: string;
    chargeable_price: number;
    date_from?: string;
    date_to?: string;
    multiunit_id?: string;
    number_of_guests?: number;
  }): Promise<void> {
    const {
      reservation_id,
      chargeable_price,
      date_from,
      date_to,
      multiunit_id,
      number_of_guests,
    } = params;

    const updateFields: string[] = ['chargeable_price = ?'];
    const updateValues: any[] = [chargeable_price];

    if (date_from) {
      updateFields.push('date_from = ?');
      updateValues.push(date_from);
    }
    if (date_to) {
      updateFields.push('date_to = ?');
      updateValues.push(date_to);
    }
    if (multiunit_id) {
      updateFields.push('multiunit_id = ?');
      updateValues.push(multiunit_id);
    }
    if (number_of_guests) {
      updateFields.push('number_of_guests = ?');
      updateValues.push(number_of_guests);
    }

    updateValues.push(reservation_id);

    await this.dataSource.query(
      `UPDATE reservations SET ${updateFields.join(', ')} WHERE reservation_id = ?`,
      updateValues,
    );

    // Log the direct DB update
    await this.dataSource.query(
      `INSERT INTO logs (key_type, \`key\`, log_type, data, date) VALUES (?, ?, ?, ?, NOW())`,
      [
        'reservation',
        reservation_id,
        'direct_db_update',
        JSON.stringify({
          reservation_id,
          chargeable_price,
          date_from,
          date_to,
          multiunit_id,
          number_of_guests,
          reason: 'Past or cancelled reservation - RU API bypassed',
          timestamp: new Date().toISOString(),
        }),
      ],
    );
  }

  /**
   * Get current minimum stay from calendar endpoint
   */
  private async getCurrentMinimumStay(
    propertyId: string,
    dateFrom: string,
    dateTo: string,
  ): Promise<number | null> {
    try {
      const calendarUrl = `https://api.gptpricing.com/calendar/listing/${propertyId}`;
      const headers = {
        'Content-Type': 'application/json',
        'x-auth-key': 'fwkh2398yh2l*fkhwjlb_fwe+fwkjf23',
      };

      const queryParams = new URLSearchParams({
        externalListingId: propertyId,
        startDate: dateFrom,
        endDate: dateTo,
      });

      const response = await firstValueFrom(
        this.httpService.get(`${calendarUrl}?${queryParams.toString()}`, {
          headers,
        }),
      );

      // Extract minimum stay from response
      if (response.data && response.data.length > 0) {
        // Assuming the response contains calendar data with minStay field
        const calendarData = response.data[0];
        return calendarData.minStay || calendarData.minimumStay || null;
      }

      return null;
    } catch (error) {
      console.error('Error fetching current minimum stay:', error);
      return null;
    }
  }

  /**
   * Update minimum stay using Rentals United API
   */
  private async updateMinimumStay(
    propertyId: string,
    dateFrom: string,
    dateTo: string,
    minStay: number,
    username: string,
    password: string,
  ): Promise<void> {
    try {
      const xmlPayload = `
        <Push_PutAvbUnits_RQ>
          <Authentication>
            <UserName>${username}</UserName>
            <Password>${password}</Password>
          </Authentication>
          <MuCalendar PropertyID="${propertyId}">
            <Date From="${dateFrom}" To="${dateTo}">
              <MS>${minStay}</MS>
            </Date>
          </MuCalendar>
        </Push_PutAvbUnits_RQ>
      `;

      const url = 'https://rm.rentalsunited.com/api/Handler.ashx';
      const headers = {
        'Content-Type': 'application/xml',
        'Cache-control': 'no-cache',
      };

      const response = await firstValueFrom(
        this.httpService.post(url, xmlPayload, { headers }),
      );

      console.log(
        `Updated minimum stay to ${minStay} for property ${propertyId}`,
      );
    } catch (error) {
      console.error('Error updating minimum stay:', error);
      throw error;
    }
  }

  /**
   * Retry reservation modification after updating minimum stay
   */
  private async retryReservationModification(
    params: {
      comments: string;
      apiKeyId?: string;
      reservation_id: string;
      current: {
        property_id: string;
        date_from: string;
        date_to: string;
        res_apa_id: string;
      };
      modify: {
        property_id: string;
        date_from: string;
        date_to: string;
        client_price: number;
        number_of_guests: number;
      };
    },
    username: string,
    password: string,
  ) {
    const xmlPayload = `
      <Push_ModifyStay_RQ>
        <Authentication>
          <UserName>${username}</UserName>
          <Password>${password}</Password>
        </Authentication>
        <ReservationID>${params.reservation_id}</ReservationID>
        <Current>
          <PropertyID>${params.current.property_id}</PropertyID>
          <DateFrom>${params.current.date_from}</DateFrom>
          <DateTo>${params.current.date_to}</DateTo>
          <ResApaID>${params.current.res_apa_id}</ResApaID>
        </Current>
        <Modify>
          <PropertyID>${params.modify.property_id}</PropertyID>
          <DateFrom>${params.modify.date_from}</DateFrom>
          <DateTo>${params.modify.date_to}</DateTo>
          <ClientPrice>${params.modify.client_price}</ClientPrice>
          <NumberOfGuests>${params.modify.number_of_guests}</NumberOfGuests>
        </Modify>
        <AllowOverbooking>false</AllowOverbooking>
        <UseCurrentPrice>true</UseCurrentPrice>
        <QuoteModeId>2</QuoteModeId>
      </Push_ModifyStay_RQ>
    `;

    const url = 'https://rm.rentalsunited.com/api/Handler.ashx';
    const headers = {
      'Content-Type': 'application/xml',
      'Cache-control': 'no-cache',
    };

    try {
      const response = await firstValueFrom(
        this.httpService.post(url, xmlPayload, { headers }),
      );

      return await parseStringPromise(response.data);
    } catch (error) {
      throw new Error(`Rentals United API retry error: ${error.message}`);
    }
  }

  /**
   * Cancel reservation in Rentals United API
   */
  // private async cancelReservationInRentalsUnited(
  //   reservation_id: string,
  //   apiKeyId?: string,
  // ) {
  //   let username: string;
  //   let password: string;

  //   if (apiKeyId) {
  //     // Use API key credentials
  //     const credentials = await this.getRentalsUnitedCredentials(apiKeyId);
  //     username = credentials.username;
  //     password = credentials.password;
  //   }

  //   const xmlPayload = `
  //     <Push_CancelReservation_RQ>
  //       <Authentication>
  //         <UserName>${username}</UserName>
  //         <Password>${password}</Password>
  //       </Authentication>
  //       <ReservationID>${reservation_id}</ReservationID>
  //       <CancelTypeID>2</CancelTypeID>
  //     </Push_CancelReservation_RQ>
  //   `;

  //   const url = 'https://rm.rentalsunited.com/api/Handler.ashx';
  //   const headers = {
  //     'Content-Type': 'application/xml',
  //     'Cache-control': 'no-cache',
  //   };

  //   try {
  //     const response = await firstValueFrom(
  //       this.httpService.post(url, xmlPayload, { headers }),
  //     );

  //     return await parseStringPromise(response.data);
  //   } catch (error) {
  //     throw new Error(`Rentals United API error: ${error.message}`);
  //   }
  // }

  private async getReservationInfo(reservation_id: string) {
    const query = `
      SELECT 
        reservation_id,
        multiunit_id,
        property_id,
        date_from,
        date_to,
        client_price,
        channel_name,
        res_apa_id,
        number_of_guests,
        nightly_rate_with_fee,
        already_paid,
        name,
        sur_name as surname,
        email,
        phone
      FROM reservations 
      WHERE reservation_id = ?
    `;

    const result = await this.dataSource.query(query, [reservation_id]);
    return result[0] || null;
  }

  /**
   * Get Rentals United reservation details
   */
  async getRUReservation(reservation_id: string, apiKeyId?: string) {
    let username: string;
    let password: string;

    if (apiKeyId) {
      // Use API key credentials
      const credentials = await this.getRentalsUnitedCredentials(apiKeyId);
      username = credentials.username;
      password = credentials.password;
    }

    const xmlPayload = `
      <Pull_GetReservationByID_RQ>
        <Authentication>
          <UserName>${username}</UserName>
          <Password>${password}</Password>
        </Authentication>
        <ReservationID>${reservation_id}</ReservationID>
      </Pull_GetReservationByID_RQ>
    `;

    const url = 'https://rm.rentalsunited.com/api/Handler.ashx';
    const headers = {
      'Content-Type': 'application/xml',
    };

    try {
      const response = await firstValueFrom(
        this.httpService.post(url, xmlPayload, { headers }),
      );

      // Check for errors like in Python code
      if (
        response.status !== 200 ||
        !response.data.includes('Success</Status>')
      ) {
        console.error('RU API status not 200:', {
          status: response.status,
          data: response.data,
          request: xmlPayload,
        });
        throw new Error(`RU API returned status ${response.status}`);
      }

      const parsedResponse = await parseStringPromise(response.data);

      // Check for API errors in response
      if (parsedResponse.error) {
        console.error('RU API error response:', {
          error: parsedResponse.error,
          request: xmlPayload,
        });
        throw new Error('RU API returned error response');
      }

      // Add rate limiting like Python code
      await new Promise((resolve) => setTimeout(resolve, 1000));

      return parsedResponse;
    } catch (error) {
      console.error('Failed to get RU reservation:', {
        reservation_id,
        error: error.message,
        request: xmlPayload,
      });
      throw new Error(`Failed to get RU reservation: ${error.message}`);
    }
  }

  // Update AlreadyPaid in Rentals United and sync our DB with fallback if RU rejects
  async updateAlreadyPaidRU(
    reservation_id: string,
    alreadyPaidNew: number,
    apiKeyId?: string,
    operationType?: 'sync' | 'update',
  ): Promise<{ status: string; message: string }> {
    // Fetch reservation info
    const res = await this.getReservationInfo(reservation_id);
    if (!res) throw new Error(`Reservation ${reservation_id} not found`);

    // Check if reservation is cancelled or date_to is in the past
    const isCancelled =
      res.reservation_status &&
      ['cancelled', 'Cancelled', 'canceled', 'Canceled'].includes(
        res.reservation_status,
      );
    const isPastDateTo = res.date_to && new Date(res.date_to) < new Date();

    // For cancelled or past reservations, update DB directly and set sync_with_ru = False
    if (isCancelled || isPastDateTo) {
      const reason = isCancelled ? 'cancelled' : 'past date_to';
      await this.dataSource.query(
        `UPDATE reservations SET already_paid = ?, sync_with_ru = 0 WHERE reservation_id = ?`,
        [alreadyPaidNew, reservation_id],
      );

      await this.logReservationModification(
        reservation_id,
        'already_paid_update',
        {
          old_already_paid: res.already_paid,
          new_already_paid: alreadyPaidNew,
          reason: `Direct DB update - ${reason}`,
          sync_with_ru: false,
        },
      );

      return { status: 'ok', message: `Updated directly in DB - ${reason}` };
    }

    // Ensure we have ResApaID
    if (!res.res_apa_id) {
      const ru_res = await this.getRUReservation(reservation_id, apiKeyId);
      const stay_info =
        ru_res?.Pull_GetReservationByID_RS?.Reservation?.[0]?.StayInfos?.[0]
          ?.StayInfo?.[0];
      res.res_apa_id = stay_info?.ResapaID?.[0];
    }

    // Build XML for Push_ModifyStay_RQ with AlreadyPaid only
    let username: string | undefined;
    let password: string | undefined;
    if (apiKeyId) {
      const creds = await this.getRentalsUnitedCredentials(apiKeyId);
      username = creds.username;
      password = creds.password;
    }
    const xmlPayload = `
      <Push_ModifyStay_RQ>
        <Authentication>
          <UserName>${username}</UserName>
          <Password>${password}</Password>
        </Authentication>
        <ReservationID>${reservation_id}</ReservationID>
        <Current>
          <PropertyID>${res.multiunit_id}</PropertyID>
          <DateFrom>${res.date_from}</DateFrom>
          <DateTo>${res.date_to}</DateTo>
          <ResApaID>${res.res_apa_id}</ResApaID>
        </Current>
        <Modify>
          <AlreadyPaid>${alreadyPaidNew}</AlreadyPaid>
        </Modify>
        <AllowOverbooking>true</AllowOverbooking>
        <UseCurrentPrice>true</UseCurrentPrice>
      </Push_ModifyStay_RQ>
    `;

    const url = 'https://rm.rentalsunited.com/api/Handler.ashx';
    const headers = {
      'Content-Type': 'application/xml',
      'Cache-control': 'no-cache',
    };

    try {
      const response = await firstValueFrom(
        this.httpService.post(url, xmlPayload, { headers }),
      );
      const parsed = await parseStringPromise(response.data);
      const code = parsed?.Push_ModifyStay_RS?.Status?.[0]?.['_'];

      // Success or tolerated errors per legacy lambda logic
      if (
        code === 'Success' ||
        code === 'DateTo cannot be in the past' ||
        code === 'You can only modify stay in confirmed reservation.'
      ) {
        // CRITICAL CHANGE: We must NEVER update already_paid directly in DB
        // For SUCCESS: RU webhook will update our DB
        // For tolerated errors: Only update DB as emergency fallback
        if (code !== 'Success') {
          // Emergency fallback for tolerated errors only
          // Also set sync_with_ru = False when updating directly
          await this.dataSource.query(
            `UPDATE reservations SET already_paid = ?, sync_with_ru = 0 WHERE reservation_id = ?`,
            [alreadyPaidNew, reservation_id],
          );
        }
        // For SUCCESS: DO NOT update DB - let RU webhook handle it

        // Log action
        await this.logReservationModification(
          reservation_id,
          'already_paid_update',
          {
            old_already_paid: res.already_paid,
            new_already_paid: alreadyPaidNew,
            ru_status: code,
          },
        );
        await this.sendAdminApiLog(
          'reservation',
          reservation_id,
          'already_paid_update',
          {
            old_already_paid: res.already_paid,
            new_already_paid: alreadyPaidNew,
            ru_status: code,
            operation: operationType || 'unknown',
          },
        );
        return { status: 'ok', message: code };
      }

      // Failure path
      await this.logReservationModification(
        reservation_id,
        'already_paid_update_failed',
        {
          old_already_paid: res.already_paid,
          attempted_new_already_paid: alreadyPaidNew,
          ru_status: code,
          raw: parsed,
        },
      );
      await this.sendAdminApiLog(
        'reservation',
        reservation_id,
        'already_paid_update_failed',
        {
          old_already_paid: res.already_paid,
          attempted_new_already_paid: alreadyPaidNew,
          ru_status: code,
          raw: parsed,
          operation: operationType || 'unknown',
        },
      );
      throw new Error(code || 'RU API error');
    } catch (error) {
      try {
        await this.sendAdminApiLog(
          'reservation',
          reservation_id,
          'already_paid_update_failed',
          {
            attempted_new_already_paid: alreadyPaidNew,
            error: error.message,
            operation: operationType || 'unknown',
          },
        );
      } catch {}
      throw new Error(`Failed updating AlreadyPaid in RU: ${error.message}`);
    }
  }

  private async logReservationModification(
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

  private async sendAdminApiLog(
    key_type: string,
    key: string,
    log_type: string,
    data: any,
  ) {
    try {
      const apiUrl =
        'https://gn6slmok95.execute-api.us-east-1.amazonaws.com/dev/admin-api/logs';
      const payload = {
        key_type,
        key,
        log_type,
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
      // Swallow external log errors
    }
  }

  /**
   * Send template email
   * TypeScript equivalent of Python send_template_email function
   */
  async sendTemplateEmail(
    guestInfo: any,
    templateId: number,
    emailOverride: string | false = false,
  ) {
    try {
      // Query to get message template
      const query = `
        SELECT message, subject FROM message_template 
        WHERE message_template.id = ?
      `;

      const results = await this.dataSource.query(query, [templateId]);

      if (results.length === 1) {
        const result = results[0];
        const subject = result.subject;

        // Handle email override
        if (emailOverride) {
          guestInfo.email = emailOverride;
        }

        // Filter out datetime objects from guest_info (equivalent to Python datetime filter)
        const filteredGuestInfo = Object.fromEntries(
          Object.entries(guestInfo).filter(
            ([key, value]) => !(value instanceof Date),
          ),
        );

        // Prepare payload for API call
        const payload = {
          comment: result.message,
          ticket_subject: subject,
          publicity: false, // Set to false for testing as requested
          reservation: filteredGuestInfo,
          email_override: emailOverride,
          ticket_status: 'solved',
        };
        // Make HTTP POST request to the API endpoint
        const apiUrl =
          'https://fqpf4b97ni.execute-api.us-east-1.amazonaws.com/dev/zendesk/create-zendesk-ticket-on-behalf';
        const headers = {
          'x-api-key': process.env.AWS_ZENDESK_TICKET_CREATE_TOKEN,
          'Content-Type': 'application/json',
        };

        const response = await firstValueFrom(
          this.httpService.post(apiUrl, payload, { headers }),
        );
        console.log(response.data);
        return response.data;
      } else {
        throw new Error(`Template with ID ${templateId} not found`);
      }
    } catch (error) {
      console.error('Error sending template email:', error);
      throw error;
    }
  }

  private getDaysFrom(startDate: string, endDate: string): number {
    const start = new Date(startDate);
    const end = new Date(endDate);
    const diffTime = end.getTime() - start.getTime();
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  }

  private calculateNights(startDate: string, endDate: string): number {
    const start = new Date(startDate);
    const end = new Date(endDate);
    const diffTime = end.getTime() - start.getTime();
    const nights = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    return nights;
  }

  private async getRentalsUnitedCredentials(apiKeyId: string): Promise<{
    username: string;
    password: string;
  }> {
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

      // Decrypt the password using the same pattern as in listing service
      const decryptedPassword = await this.guestyService.getDecryptedToken(
        ApiKeyNames.RentalsUnited,
        apiKey.rentalsUnitedPassword,
      );

      return {
        username: apiKey.rentalsUnitedUsername,
        password: decryptedPassword,
      };
    } catch (error) {
      throw new Error(
        `Failed to retrieve Rentals United credentials: ${error.message}`,
      );
    }
  }
  // private async updateCancellationFee(
  //   reservation_id: string,
  //   cancellation_fee: number,
  // ) {
  //   const query = `
  //     UPDATE reservations
  //     SET cancellation_fee_manual = ?
  //     WHERE reservation_id = ?
  //   `;

  //   await this.dataSource.query(query, [cancellation_fee, reservation_id]);
  // }

  async callHyatusSyncingWebhook(reservationId: string) {
    const updatedReservation = await this.dataSource.query(
      'SELECT * FROM reservations WHERE reservation_id = ?',
      [reservationId],
    );

    const reservationData = updatedReservation[0];

    // Format reservation data for webhook
    const formattedReservationData = Object.fromEntries(
      Object.entries(reservationData).map(([k, v]) => [
        k,
        v instanceof Date ? v.toISOString().slice(0, 19).replace('T', ' ') : v,
      ]),
    );

    // Send webhook notification for block reservation update with retries
    const apiUrl = 'https://api.gptpricing.com/pms/webhook/hyatus';
    const headers = {
      accept: '*/*',
      'Content-Type': 'application/json',
    };
    const payload = {
      event: 'reservation.updated',
      reservation: formattedReservationData,
      hyatusUserEmail: reservationData.email,
    };

    const maxAttempts = 3;
    const delayMs = 1500;
    let attempt = 0;
    let lastError: any = null;
    while (attempt < maxAttempts) {
      try {
        await firstValueFrom(
          this.httpService.post(apiUrl, payload, { headers }),
        );
        lastError = null;
        break;
      } catch (err) {
        lastError = err;
        attempt += 1;
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, delayMs));
        }
      }
    }
    if (lastError) {
      // Send notification to external alarm endpoint instead of DB log
      try {
        const alarmUrl =
          'https://us-east-1.console.aws.amazon.com/cloudwatch/home?region=us-east-1#logsV2:log-groups/log-group/$252Faws$252Flambda$252Freservationmanager-dev-handle_alarm';
        if (alarmUrl) {
          await firstValueFrom(
            this.httpService.post(
              alarmUrl,
              {
                source: 'hyatus-backend',
                event: 'reservation.sync_webhook_failed',
                reservationId,
                error: lastError?.message || 'unknown_error',
              },
              {
                headers: { 'Content-Type': 'application/json' },
                validateStatus: (s) => s < 500,
              },
            ),
          );
        }
      } catch {}
    }
  }

  /**
   * Generate a new unique reservation ID
   */
  // private async generateNewReservationId(): Promise<string> {
  //   const timestamp = Date.now().toString();
  //   const random = Math.random().toString(36).substring(2, 8).toUpperCase();
  //   const newId = `SPL${timestamp.slice(-6)}${random}`;

  //   // Check if ID already exists (very unlikely but good practice)
  //   const existing = await this.dataSource.query(
  //     'SELECT reservation_id FROM reservations WHERE reservation_id = ?',
  //     [newId]
  //   );

  //   if (existing.length > 0) {
  //     // If by chance it exists, try again
  //     return this.generateNewReservationId();
  //   }

  //   return newId;
  // }

  /**
   * Log split reservation operation
   */
  private async logSplitReservation(
    originalReservationId: string,
    newReservationId: string,
    splitDetails: any,
    comments?: string,
    user?: any,
  ) {
    try {
      const logData = {
        operation: 'split_reservation',
        original_reservation_id: originalReservationId,
        new_reservation_id: newReservationId,
        split_details: splitDetails,
        timestamp: new Date().toISOString(),
        user_email: user?.email || 'system',
        comments: comments || '',
      };

      console.log(
        'Split reservation operation logged:',
        JSON.stringify(logData, null, 2),
      );

      // Insert split operation log into database
      await this.dataSource.query(
        `INSERT INTO logs (key_type, \`key\`, log_type, data, date) VALUES (?, ?, ?, ?, ?)`,
        [
          'reservation',
          originalReservationId,
          'reservation_split_operation',
          JSON.stringify(logData),
          new Date(),
        ],
      );

      // Also log for the new reservation
      await this.dataSource.query(
        `INSERT INTO logs (key_type, \`key\`, log_type, data, date) VALUES (?, ?, ?, ?, ?)`,
        [
          'reservation',
          newReservationId,
          'reservation_split_created',
          JSON.stringify({
            ...logData,
            operation: 'split_reservation_created',
            parent_reservation_id: originalReservationId,
          }),
          new Date(),
        ],
      );
    } catch (error) {
      console.error('Failed to log split reservation:', error.message);
    }
  }

  /**
   * Revert reservation modification (restore original dates and price)
   */
  private async revertReservationModification(
    originalRes: any,
    apiKeyId?: string,
  ) {
    try {
      await this.modifyStayInRentalsUnited({
        apiKeyId,
        comments: 'Reverting split reservation due to failure',
        reservation_id: originalRes.reservation_id,
        current: {
          property_id: originalRes.multiunit_id,
          date_from: originalRes.date_from,
          date_to: originalRes.date_to, // This might be the modified date
          res_apa_id: originalRes.res_apa_id,
        },
        modify: {
          property_id: originalRes.multiunit_id,
          date_from: originalRes.date_from,
          date_to: originalRes.date_to,
          client_price: originalRes.client_price,
          number_of_guests: originalRes.number_of_guests,
        },
      });
    } catch (error) {
      console.error('Failed to revert reservation modification:', error);
      // Don't throw here as we're already in an error state
    }
  }

  /**
   * Insert new reservation into database
   */
  private async insertNewReservationToDatabase(reservationData: {
    reservation_id: string;
    multiunit_id: string;
    property_id: string;
    date_from: string;
    date_to: string;
    client_price: number;
    number_of_guests: number;
    channel_name: string;
    name: string;
    surname: string;
    email: string;
    phone: string;
    already_paid: number;
  }) {
    const query = `
      INSERT INTO reservations (
        reservation_id, multiunit_id, property_id, date_from, date_to, client_price,
        number_of_guests, channel_name, name, sur_name, email, phone,
        already_paid, reservation_status, date_inquiry_created
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', NOW())
    `;

    await this.dataSource.query(query, [
      reservationData.reservation_id,
      reservationData.multiunit_id,
      reservationData.property_id,
      reservationData.date_from,
      reservationData.date_to,
      reservationData.client_price,
      reservationData.number_of_guests,
      reservationData.channel_name,
      reservationData.name,
      reservationData.surname, // This maps to sur_name column in database
      reservationData.email,
      reservationData.phone,
      reservationData.already_paid,
    ]);
  }

  /**
   * Create a reservation in Rentals United with fixed pricing (no automatic price adjustments)
   * Used for split reservations to maintain proportional pricing
   */
  private async createRentalsUnitedReservationWithFixedPrice(
    createReservationDto: any,
  ): Promise<string> {
    const {
      apiKeyId,
      propertyId,
      dateFrom,
      dateTo,
      numberOfGuests,
      clientPrice,
      alreadyPaid,
      name,
      surname,
      email,
      phone,
      address,
      zipCode,
      comments,
    } = createReservationDto;

    // Get credentials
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

    const url = 'https://rm.rentalsunited.com/api/Handler.ashx';

    // Build the XML payload for Push_PutConfirmedReservationMulti_RQ
    const xmlPayload = `
      <Push_PutConfirmedReservationMulti_RQ>
        <Authentication>
          <UserName>${credentials.username}</UserName>
          <Password>${credentials.password}</Password>
        </Authentication>
        <Reservation>
          <StayInfos>
            <StayInfo>
              <PropertyID>${propertyId}</PropertyID>
              <DateFrom>${dateFrom}</DateFrom>
              <DateTo>${dateTo}</DateTo>
              <NumberOfGuests>${numberOfGuests}</NumberOfGuests>
              <Costs>
                <RUPrice>${clientPrice || 0}</RUPrice>
                <ClientPrice>${clientPrice || 0}</ClientPrice>
                <AlreadyPaid>${alreadyPaid || 0}</AlreadyPaid>
              </Costs>
            </StayInfo>
          </StayInfos>
          <CustomerInfo>
            <Name>${name}</Name>
            <SurName>${surname}</SurName>
            <Email>${email}</Email>
            <Phone>${phone || ''}</Phone>
            <Address>${address || ''}</Address>
            <ZipCode>${zipCode || ''}</ZipCode>
            <LanguageID>1</LanguageID>
          </CustomerInfo>
          <Comments>${JSON.stringify({ default_comments: comments || '' })}</Comments>
        </Reservation>
        <QuoteModeId>2</QuoteModeId>
      </Push_PutConfirmedReservationMulti_RQ>
    `;

    console.log(
      'Split reservation XML payload (with fixed pricing):',
      xmlPayload,
    );

    const headers = {
      'Content-Type': 'application/xml',
      'Cache-control': 'no-cache',
    };

    try {
      const response = await firstValueFrom(
        this.httpService.post(url, xmlPayload, { headers }),
      );

      // Parse the XML response
      const parsedResponse = await parseStringPromise(response.data);
      const status =
        parsedResponse?.Push_PutConfirmedReservationMulti_RS?.Status?.[0];
      const reservationId =
        parsedResponse?.Push_PutConfirmedReservationMulti_RS
          ?.ReservationID?.[0];

      console.log('Split reservation creation status:', status);

      // Handle Status ID '1' (no availability) - try minimum stay validation for split reservations
      if (status?.$.ID === '1') {
        console.log(
          'Split reservation creation failed with Status ID 1 (no availability), attempting minimum stay validation...',
        );

        const retryResponse =
          await this.handleMinimumStayValidationForSplitCreation(
            {
              apiKeyId,
              propertyId,
              dateFrom,
              dateTo,
              numberOfGuests,
              clientPrice,
              alreadyPaid,
              name,
              surname,
              email,
              phone,
              address,
              zipCode,
              comments,
            },
            credentials.username,
            credentials.password,
            parsedResponse,
          );

        const retryStatus =
          retryResponse?.Push_PutConfirmedReservationMulti_RS?.Status?.[0];
        console.log('Split reservation retry status:', retryStatus);

        if (retryResponse && retryStatus?.$.ID === '0') {
          const retryReservationId =
            retryResponse.Push_PutConfirmedReservationMulti_RS
              ?.ReservationID?.[0];
          if (retryReservationId) {
            console.log(
              `Split reservation created successfully after minimum stay adjustment: ${retryReservationId}`,
            );
            return retryReservationId;
          }
        } else if (retryStatus) {
          // If retry failed, throw the retry error instead of the original error
          throw new Error(
            `Split reservation failed after minimum stay retry: ${retryStatus._}`,
          );
        }
      }

      // Handle Status ID '34' (invalid price) - FOR SPLIT RESERVATIONS, MAINTAIN PROPORTIONAL PRICING
      if (status?.$.ID === '34') {
        const errorMessage = status?._;
        console.log(
          'Split reservation creation failed with Status ID 34 (pricing error):',
          errorMessage,
        );

        // Extract suggested price for logging purposes
        const priceMatch = errorMessage.match(/Correct price is:(\d+\.?\d*)/);
        const suggestedPrice = priceMatch ? parseFloat(priceMatch[1]) : null;

        console.log(
          `Rentals United suggests price: ${suggestedPrice}, but maintaining proportional price: ${clientPrice}`,
        );

        // For split reservations, we maintain the proportional pricing
        // Throw an error with detailed information for manual review
        throw new Error(
          `Split reservation pricing conflict: Rentals United suggests ${suggestedPrice} but proportional pricing requires ${clientPrice}. ` +
            `This split reservation may need manual adjustment in Rentals United system.`,
        );
      }

      // Handle other status errors normally
      if (status?.$.ID !== '0') {
        throw new Error(`Rentals United API error: ${status?._}`);
      }

      if (!reservationId) {
        throw new Error('No reservation ID returned from Rentals United');
      }

      console.log(
        `Split reservation created successfully with fixed price: ${clientPrice}, RU ID: ${reservationId}`,
      );
      return reservationId;
    } catch (error) {
      throw new Error(
        `Failed to create split reservation in Rentals United: ${error.message}`,
      );
    }
  }

  /**
   * Handle minimum stay validation for split reservation creation when Status ID is '1'
   */
  private async handleMinimumStayValidationForSplitCreation(
    params: {
      apiKeyId: string;
      propertyId: string;
      dateFrom: string;
      dateTo: string;
      numberOfGuests: number;
      clientPrice?: number;
      alreadyPaid?: number;
      name: string;
      surname: string;
      email: string;
      phone?: string;
      address?: string;
      zipCode?: string;
      comments?: string;
    },
    username: string,
    password: string,
    originalResponse: any,
  ) {
    try {
      // Calculate the length of the attempted reservation
      const dateFrom = new Date(params.dateFrom);
      const dateTo = new Date(params.dateTo);
      const reservationLength = Math.ceil(
        (dateTo.getTime() - dateFrom.getTime()) / (1000 * 60 * 60 * 24),
      );

      console.log(`Split reservation length: ${reservationLength} days`);

      // Get current calendar availability (minimum stay and available units)
      const calendarData = await this.getCalendarAvailabilityForSplitCreation(
        params.propertyId,
        params.dateFrom,
        params.dateTo,
      );

      const currentMinStay = calendarData?.minStay;
      const availableUnits = calendarData?.availableUnits || 1; // Default to 1 if not available

      console.log(
        `Current minimum stay for split creation: ${currentMinStay}, Available units: ${availableUnits}`,
      );

      // Check if minimum stay is greater than the reservation length
      if (currentMinStay && currentMinStay > reservationLength) {
        console.log(
          `Minimum stay (${currentMinStay}) is greater than split reservation length (${reservationLength}), updating temporarily for creation...`,
        );

        // Update minimum stay to match reservation length while preserving available units
        await this.updateMinimumStayForSplitCreation(
          params.propertyId,
          params.dateFrom,
          params.dateTo,
          reservationLength,
          availableUnits,
          username,
          password,
        );

        // Wait for the API to process the minimum stay update and verify
        console.log(
          'Waiting for Rentals United API to process minimum stay update...',
        );
        await this.getCalendarAvailabilityForSplitCreation(
          params.propertyId,
          params.dateFrom,
          params.dateTo,
        );

        // Retry the split reservation creation with fixed pricing
        const retryResponse = await this.retrySplitReservationCreation(
          params,
          username,
          password,
        );
        console.log(
          'Split reservation retry response status:',
          retryResponse?.Push_PutConfirmedReservationMulti_RS?.Status?.[0],
        );

        // Revert minimum stay back to original value while preserving available units
        console.log(
          `Reverting minimum stay back to ${currentMinStay} for property ${params.propertyId}`,
        );
        await this.updateMinimumStayForSplitCreation(
          params.propertyId,
          params.dateFrom,
          params.dateTo,
          currentMinStay,
          availableUnits,
          username,
          password,
        );

        return retryResponse;
      } else {
        console.log(
          `Minimum stay validation failed for split creation: currentMinStay=${currentMinStay}, reservationLength=${reservationLength}`,
        );
        return originalResponse;
      }
    } catch (error) {
      console.error(
        'Error in minimum stay validation for split creation:',
        error,
      );
      return originalResponse;
    }
  }

  /**
   * Get current minimum stay and available units from Rentals United API for split creation
   */
  private async getCalendarAvailabilityForSplitCreation(
    propertyId: string,
    dateFrom: string,
    dateTo: string,
  ): Promise<{ minStay: number | null; availableUnits: number | null } | null> {
    try {
      // Get credentials using the same method as the main service
      const credentials = await this.getRentalsUnitedCredentials(
        '67f500bda4f9f50224f6e2cb',
      );

      // Use HTTP service to fetch calendar data directly
      const calendarUrl = `https://api.gptpricing.com/calendar/listing/${propertyId}`;
      const headers = {
        'Content-Type': 'application/json',
        'x-auth-key': 'fwkh2398yh2l*fkhwjlb_fwe+fwkjf23',
      };

      const queryParams = new URLSearchParams({
        externalListingId: propertyId,
        startDate: dateFrom,
        endDate: dateTo,
      });

      const response = await firstValueFrom(
        this.httpService.get(`${calendarUrl}?${queryParams.toString()}`, {
          headers,
        }),
      );

      // Extract minimum stay and available units from response
      if (response.data && response.data.length > 0) {
        console.log(
          'Calendar availability data for split creation:',
          response.data,
        );

        // Get the first day's data as reference
        const firstDay = response.data[0];

        return {
          minStay: firstDay.minStay || firstDay.minimumStay || null,
          availableUnits:
            firstDay.unitsAvailable || firstDay.availableUnits || 1, // Default to 1
        };
      }

      return null;
    } catch (error) {
      console.error(
        'Error fetching calendar availability for split creation:',
        error,
      );
      // Return default values to prevent blocking
      return {
        minStay: null,
        availableUnits: 1,
      };
    }
  }

  /**
   * Update minimum stay using Rentals United API for split creation
   * Also preserves the number of available units to avoid changing availability
   */
  private async updateMinimumStayForSplitCreation(
    propertyId: string,
    dateFrom: string,
    dateTo: string,
    minStay: number,
    availableUnits: number,
    username: string,
    password: string,
  ): Promise<void> {
    try {
      const xmlPayload = `
        <Push_PutAvbUnits_RQ>
          <Authentication>
            <UserName>${username}</UserName>
            <Password>${password}</Password>
          </Authentication>
          <MuCalendar PropertyID="${propertyId}">
            <Date From="${dateFrom}" To="${dateTo}">
              <U>${availableUnits}</U>
              <MS>${minStay}</MS>
              <C>4</C>
            </Date>
          </MuCalendar>
        </Push_PutAvbUnits_RQ>
      `;

      const url = 'https://rm.rentalsunited.com/api/Handler.ashx';
      const headers = {
        'Content-Type': 'application/xml',
        'Cache-control': 'no-cache',
      };

      const response = await firstValueFrom(
        this.httpService.post(url, xmlPayload, { headers }),
      );
      console.log(
        `Updated minimum stay to ${minStay} and preserved ${availableUnits} available units for property ${propertyId} during split creation`,
      );
    } catch (error) {
      console.error('Error updating minimum stay for split creation:', error);
      throw error;
    }
  }

  /**
   * Retry split reservation creation after updating minimum stay
   */
  private async retrySplitReservationCreation(
    params: {
      apiKeyId: string;
      propertyId: string;
      dateFrom: string;
      dateTo: string;
      numberOfGuests: number;
      clientPrice?: number;
      alreadyPaid?: number;
      name: string;
      surname: string;
      email: string;
      phone?: string;
      address?: string;
      zipCode?: string;
      comments?: string;
    },
    username: string,
    password: string,
  ) {
    const url = 'https://rm.rentalsunited.com/api/Handler.ashx';

    // Build the XML payload for Push_PutConfirmedReservationMulti_RQ (with fixed pricing)
    const xmlPayload = `
      <Push_PutConfirmedReservationMulti_RQ>
        <Authentication>
          <UserName>${username}</UserName>
          <Password>${password}</Password>
        </Authentication>
        <Reservation>
          <StayInfos>
            <StayInfo>
              <PropertyID>${params.propertyId}</PropertyID>
              <DateFrom>${params.dateFrom}</DateFrom>
              <DateTo>${params.dateTo}</DateTo>
              <NumberOfGuests>${params.numberOfGuests}</NumberOfGuests>
              <Costs>
                <RUPrice>${params.clientPrice || 0}</RUPrice>
                <ClientPrice>${params.clientPrice || 0}</ClientPrice>
                <AlreadyPaid>${params.alreadyPaid || 0}</AlreadyPaid>
              </Costs>
            </StayInfo>
          </StayInfos>
          <CustomerInfo>
            <Name>${params.name}</Name>
            <SurName>${params.surname}</SurName>
            <Email>${params.email}</Email>
            <Phone>${params.phone || ''}</Phone>
            <Address>${params.address || ''}</Address>
            <ZipCode>${params.zipCode || ''}</ZipCode>
            <LanguageID>1</LanguageID>
          </CustomerInfo>
          <Comments>${JSON.stringify({ default_comments: params.comments || '' })}</Comments>
        </Reservation>
        <QuoteModeId>2</QuoteModeId>
      </Push_PutConfirmedReservationMulti_RQ>
    `;

    console.log('Split reservation retry XML payload:', xmlPayload);

    const headers = {
      'Content-Type': 'application/xml',
      'Cache-control': 'no-cache',
    };

    try {
      const response = await firstValueFrom(
        this.httpService.post(url, xmlPayload, { headers }),
      );

      return await parseStringPromise(response.data);
    } catch (error) {
      throw new Error(
        `Rentals United API retry error for split creation: ${error.message}`,
      );
    }
  }
}
