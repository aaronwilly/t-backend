import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { EditReservationDto } from './dto/reservation.dto';
import {
  CreateAdditionalGuestDto,
  UpdateAdditionalGuestDto,
  AdditionalGuestResponseDto,
} from './dto/additional-guest.dto';
import { ReservationPaymentsResponseDto } from './dto/payment-response.dto';
import { RentalsUnitedAlreadyPaidService } from 'src/rentals-united/rentals-united-already-paid.service';
import { firstValueFrom } from 'rxjs';
import { ReservationModificationService } from './zendesk-modification-reservation.service';
import { ZendeskReservationsService } from './zendesk-reservation.service';

@Injectable()
export class ZendeskReservationDetailsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly httpService: HttpService,
    private readonly reservationModificationService: ReservationModificationService,
    private readonly ruAlreadyPaidService: RentalsUnitedAlreadyPaidService,
    @Inject(forwardRef(() => ZendeskReservationsService))
    private readonly reservationsService: ZendeskReservationsService,
  ) {}

  async getReservationDetail(reservationId: string) {
    const query = `
    SELECT 
      r.*, u.*, pr.*, ma.* , b.*
    FROM reservations r
    LEFT JOIN users u ON r.user_id = u.user_id
    LEFT JOIN perm_res pr ON r.reservation_id = pr.reservation_id
    LEFT JOIN multiunit_attributes ma ON r.multiunit_id = ma.multiunit_id
    LEFT JOIN apartment_attributes aa ON r.property_id = aa.internal_name
    LEFT JOIN buildings b ON aa.building = b.building_name
    WHERE r.reservation_id = ?
    LIMIT 1
  `;

    const result = await this.dataSource.query(query, [reservationId]);
    if (!result.length) throw new NotFoundException('Reservation not found');
    const reservation = result[0];
    const aptQuery = `SELECT * FROM apartment_attributes WHERE internal_name = ?`;
    const aptResult = await this.dataSource.query(aptQuery, [
      reservation.property_id,
    ]);
    if (aptResult[0]) {
      Object.assign(reservation, aptResult[0]);
    }

    const addonsQuery = `
      SELECT ra.*, a.name AS service_name 
      FROM reservations_addons ra 
      LEFT JOIN addons a ON ra.service_id = a.idaddons 
      WHERE ra.reservation_id = ?
    `;
    const addons = await this.dataSource.query(addonsQuery, [reservationId]);

    const reviewQuery = `SELECT * FROM reviews WHERE reservation_id = ?`;
    const reviewResult = await this.dataSource.query(reviewQuery, [
      reservationId,
    ]);
    const review = reviewResult[0] || null;

    // Optimized query with LIMIT to prevent fetching thousands of rows
    const logsQuery = `SELECT * FROM logs WHERE \`key\` = ? AND key_type IN ('reservation', 'reservation_addon') ORDER BY date DESC LIMIT 100`;
    const logsResult = await this.dataSource.query(logsQuery, [reservationId]);

    const access_code_psnQuery = `SELECT access_code, building_access_code, parking_spot_number, access_buzzer_mode FROM apartment_attributes WHERE internal_name = ?`;
    const aptQueryResult = await this.dataSource.query(access_code_psnQuery, [
      result[0].property_id,
    ]);
    const additionalGuests = await this.dataSource.query(
      `
      SELECT ag.id, ag.reservation_id, ag.name, ag.sur_name, ag.email, ag.phone, ag.is_primary_guest
      FROM additional_guests ag
      LEFT JOIN reservations r ON ag.reservation_id = r.reservation_id
      WHERE ag.reservation_id = ?
      `,
      [reservationId],
    );
    const relatedResQuery = `
      SELECT reservation_id, date_from, date_to, property_id
      FROM reservations
      WHERE user_id = (
        SELECT user_id FROM reservations WHERE reservation_id = ?
      )
      AND reservation_id != ?
      ORDER BY date_from DESC
    `;
    const relatedReservations = await this.dataSource.query(relatedResQuery, [
      reservationId,
      reservationId,
    ]);

    let parsedBackgroundCheck: any = {};
    try {
      if (typeof reservation.background_check_results === 'string') {
        const parsed = JSON.parse(reservation.background_check_results);
        parsedBackgroundCheck = Array.isArray(parsed) ? parsed[0] : parsed;
      } else if (Array.isArray(reservation.background_check_results)) {
        parsedBackgroundCheck = reservation.background_check_results[0] ?? {};
      } else if (
        typeof reservation.background_check_results === 'object' &&
        reservation.background_check_results !== null
      ) {
        parsedBackgroundCheck = reservation.background_check_results;
      }
    } catch (e) {
      parsedBackgroundCheck = {};
    }

    const miniCalendar = await this.getMiniCalendar(reservationId);

    return {
      reservationId: reservation.reservation_id,
      zendesk_user_id: reservation.zendesk_user_id,
      zendesk_channel_ticket_id: reservation.zendesk_channel_ticket_id,
      breezeway_cleaning_id: reservation.breezeway_cleaning_id,
      breezeway_id: reservation.breezeway_id,
      latch_access: reservation.latch_access === '1',
      is_archived: reservation.is_archived === '1',
      multiunit_id: reservation.multiunit_id,
      reason_for_travel_personalization:
        reservation.reason_for_travel_personalization,
      reason_for_travel_sentiment_classification:
        reservation.reason_for_travel_sentiment_classification,
      sync_with_ru: reservation.sync_with_ru,
      auto_switch_ru_back: reservation.auto_switch_ru_back,
      guest: {
        name: `${reservation.name} ${reservation.sur_name}`,
        phone: reservation.phone,
        email: reservation.email,
        guestEmail: reservation.guest_email,
        address: reservation.guest_address,
      },
      channel: {
        name: reservation.channel_name,
        externalId: reservation.channel_res_id,
      },
      status: reservation.reservation_status,
      checkin: reservation.date_from,
      checkout: reservation.date_to,
      lengthOfStay: reservation.length_of_stay,
      numberOfGuests: reservation.number_of_guests,
      nightlyRate: reservation.nightly_rate,
      cancellationFees: {
        manual: reservation.cancellation_fee_manual,
        default: reservation.cancellation_fee_default,
        actual: reservation.cancellation_fee,
      },
      feedback: {
        sentiment: reservation.gpt_sentiment,
        negative: reservation.gpt_satisfaction_core_negative,
        positive: reservation.gpt_satisfaction_core_positive,
        guestHadIssue: reservation.gpt_guest_had_issue,
        cleaningComplaint: reservation.cleaning_complaint,
        cleaningReason: reservation.gpt_cleaning_complaint_reason,
        apartmentDecaying: reservation.gpt_apartment_decaying,
        decayingReason: reservation.gpt_apartment_decaying_core,
        shortSummary: reservation.gpt_short_summary,
        shortSummaryUpdatedTime: reservation.gpt_short_summary_updated_time,
        cleanlinessHighlighted: reservation.gpt_cleanliness_highlighted,
        missingEssentials: reservation.gpt_missing_essentials,
        missingEssentialsItems: reservation.gpt_missing_essentials_items,
      },
      home: {
        apt_codes: reservation.apt_codes,
        multiunitId: reservation.multiunit_id,
        internalName: reservation.internal_name,
        unitNumber: reservation.unit_number,
        accessCode: aptQueryResult[0]?.access_code,
        accessBuzzerMode: aptQueryResult[0]?.access_buzzer_mode,
        buildingAccessCode: aptQueryResult[0]?.building_access_code,
        building: reservation.building,
        wifi: reservation.apt_wifi,
        wifiPassword: reservation.apt_wifi_passwd,
        buildingWifi: reservation.building_wifi,
        buildingWifiPassword: reservation.building_wifi_passwd,
        parkingSpot: aptQueryResult[0]?.parking_spot_number,
        guestPortal: reservation.guest_portal_page,
        sameDayPortal: reservation.same_day_guest_portal_page,
        trashInstructions: reservation.trash_room_instructions,
        elevatorInstructions: reservation.elevator_instructions,
        parkingInstructions: reservation.parking_instructions,
        parkingGarageLevel: reservation.parking_garage_level,
        listingName: reservation.listing_name,
        vehicleType: reservation.vehicle_type,
        preferred_unit: reservation.preferred_unit,
        pet_type: reservation.pet_type,
        show_admin_portal: reservation.show_admin_portal,
        elementor_apt_link_id: reservation.elementor_apt_link_id,
        fortress: reservation.fortress,
        parcel_pending_package_room: reservation.parcel_pending_package_room,
        parcel_pending_min_stay: reservation.parcel_pending_min_stay,
        parcel_pending_apt_exception: reservation.parcel_pending_apt_exception,
        parcel_pending_apt_exception_reason:
          reservation.parcel_pending_apt_exception_reason,
        apartment_attributes_apt_ready:
          reservation.apartment_attributes_apt_ready,
        parking_instructions_level: reservation.parking_instructions_level,
        current_occupant: reservation.current_occupant,
      },
      meta: {
        city: reservation.city,
        address: reservation.address,
        googleMaps: reservation.google_maps_url,
        bedrooms: reservation.bedrooms,
        bathrooms: reservation.bathrooms,
        beds: reservation.beds,
        checkinTime: reservation.checkin_time,
        checkoutTime: reservation.checkout_time,
        booking_com_hotel_id: reservation.booking_com_hotel_id,
        expedia_hotel_id: reservation.expedia_hotel_id,
      },
      permRes: {
        createdAt: reservation.date_created,
        token: reservation.token,
        vehicleType: reservation.vehicle_type,
        vehicleTypeTwo: reservation.vehicle_type_two,
        preferredUnit: reservation.preferred_unit,
        petType: reservation.pet_type,
        hasPet: reservation.has_pet,
        autohost_reservation_id: reservation.autohost_reservation_id,
        hyatus_order_id: reservation.hyatus_order_id,
        stripe_customer_id: reservation.stripe_customer_id,
        initial_payment_method: reservation.initial_payment_method,
        payment_link_used: reservation.payment_link_used,
        parcel_pending_email: reservation.parcel_pending_email,
        parcel_pending_exception: reservation.parcel_pending_exception,
        pre_stay_blocked: reservation.num_pre_stay_blocked_days,
        post_stay_blocked: reservation.num_post_stay_blocked_days,
        preferred_phone: reservation.preferred_phone,
        number_of_vehicles: reservation.number_of_vehicles,
        notes: reservation.notes,
        additional_contact_emails: reservation.additional_contact_emails,
        disable_auto_messaging: reservation.disable_auto_messaging,
        banned: reservation.banned,
        attach_one_day_gap_fix: reservation.attach_one_day_gap_fix,
        autohost_required: reservation.autohost_required,
        autohost_completed: reservation.autohost_completed,
        birthdate: reservation.birthdate,
        selfie_id_completed: reservation.selfie_id_completed,
        selfie_id_required: reservation.selfie_id_required,
        id_verified_submitted: reservation.id_verified_submitted,
        hyatus_screening_approved: reservation.hyatus_screening_approved,
      },
      // All reservation table fields
      reservation_id: reservation.reservation_id,
      property_id: reservation.property_id,
      last_mod: reservation.last_mod,
      date_from: reservation.date_from,
      date_to: reservation.date_to,
      number_of_guests: reservation.number_of_guests,
      ru_price: reservation.ru_price,
      client_price: reservation.client_price,
      already_paid: reservation.already_paid,
      after_fees: reservation.after_fees,
      gpt_price_rate: reservation.gpt_price_rate,
      chargeable_price: reservation.chargeable_price,
      name: reservation.name,
      sur_name: reservation.sur_name,
      email: reservation.email,
      phone: reservation.phone,
      creator: reservation.creator,
      cancel_type_id: reservation.cancel_type_id,
      guest_address: reservation.guest_address,
      zip_code: reservation.zip_code,
      country_id: reservation.country_id,
      comments: reservation.comments,
      units: reservation.units,
      payment_schedule: reservation.payment_schedule,
      payment_schedule_v2: reservation.payment_schedule_v2,
      channel_name: reservation.channel_name,
      user_id: reservation.user_id,
      cleaning_fee: reservation.cleaning_fee,
      res_apa_id: reservation.res_apa_id,
      length_of_stay: reservation.length_of_stay,
      nightly_rate_with_fee: reservation.nightly_rate_with_fee,
      nightly_rate_less_local_tax: reservation.nightly_rate_less_local_tax,
      nightly_rate: reservation.nightly_rate,
      early_checkin: reservation.early_checkin,
      late_checkout: reservation.late_checkout,
      last_modified_res_cols: reservation.last_modified_res_cols,
      date_inquiry_created: reservation.date_inquiry_created,
      parent_reservation_id: reservation.parent_reservation_id,
      hide_content: reservation.hide_content,
      locked_unit_assignment: reservation.locked_unit_assignment,
      subunit_ru_multiunit_id: reservation.subunit_ru_multiunit_id,
      owner_payout: reservation.owner_payout,
      zendesk_custom_object_id: reservation.zendesk_custom_object_id,
      address: reservation.address,
      white_label: reservation.white_label,
      white_label_text: reservation.white_label_text,
      local_tax: reservation.local_tax,
      after_tax: reservation.after_tax,
      channel_fee: reservation.channel_fee,
      credit_card_fee: reservation.credit_card_fee,
      cancellation_fee_manual: reservation.cancellation_fee_manual,
      cancellation_fee_default: reservation.cancellation_fee_default,
      pet_fee: reservation.pet_fee,
      midstay_rating: reservation.midstay_rating,
      reservation_status: reservation.reservation_status,
      channel_res_id: reservation.channel_res_id,
      internal_note_sent: reservation.internal_note_sent,
      vrbo_fee_waived: reservation.vrbo_fee_waived,
      vip_expedia: Number(reservation.vip_expedia),
      booked_on_behalf_of: reservation.booked_on_behalf_of,
      cancelled_on: reservation.cancelled_on,
      cancellation_policy_text: reservation.cancellation_policy_text,
      cancellation_fee: reservation.cancellation_fee,
      cancellation_fee_approval_date:
        reservation.cancellation_fee_approval_date,
      stolen: reservation.stolen,
      initial_reservation_note: reservation.initial_reservation_note,
      country_code: reservation.country_code,
      country: reservation.country,
      payments_processing_total: reservation.payments_processing_total,
      company_name: reservation.company_name,
      company_tax_id: reservation.company_tax_id,
      guest_had_issue: reservation.guest_had_issue,
      gptpricing_posted_rate: reservation.gptpricing_posted_rate,
      cleaning_complaint: reservation.cleaning_complaint,
      guest_state: reservation.guest_state,
      guest_email: reservation.guest_email,
      gpt_guest_had_issue: reservation.gpt_guest_had_issue,
      gpt_sentiment: reservation.gpt_sentiment,
      internal_cleaning_cost_res: reservation.internal_cleaning_cost_res,
      gpt_short_summary: reservation.gpt_short_summary,
      gpt_short_summary_updated_time:
        reservation.gpt_short_summary_updated_time,
      gpt_cleanliness_highlighted: reservation.gpt_cleanliness_highlighted,
      gpt_cleaning_complaint_reason: reservation.gpt_cleaning_complaint_reason,
      gpt_satisfaction_core_negative:
        reservation.gpt_satisfaction_core_negative,
      gpt_satisfaction_core_positive:
        reservation.gpt_satisfaction_core_positive,
      gpt_apartment_decaying: reservation.gpt_apartment_decaying,
      gpt_apartment_decaying_core: reservation.gpt_apartment_decaying_core,
      gpt_missing_essentials: reservation.gpt_missing_essentials,
      gpt_missing_essentials_items: reservation.gpt_missing_essentials_items,
      guest_review_expiration_date: reservation.guest_review_expiration_date,
      gpt_maintenance_generated: reservation.gpt_maintenance_generated,
      guest_traveler_number_of_reviews:
        reservation.guest_traveler_number_of_reviews,
      guest_traveler_rating_updated: reservation.guest_traveler_rating_updated,
      guest_traveler_reviews_summary:
        reservation.guest_traveler_reviews_summary,
      guest_traveler_rating: reservation.guest_traveler_rating,
      sub_channel: reservation.sub_channel,
      credit_card_processing_fees: reservation.credit_card_processing_fees,
      key_cafe_retrieved: reservation.key_cafe_retrieved,
      key_cafe_dropped: reservation.key_cafe_dropped,
      key_cafe_awaiting_guest: reservation.key_cafe_awaiting_guest,
      checkout_cleaning_skip: reservation.checkout_cleaning_skip,
      initial_email_unknown: reservation.initial_email_unknown,
      early_checkin_granted: reservation.early_checkin_granted,
      early_checkin_start_hour: reservation.early_checkin_start_hour,
      guest_name_preferred: reservation.guest_name_preferred,
      guest_surname_preferred: reservation.guest_surname_preferred,
      guest_phone: reservation.guest_phone,
      sent_latch_invite: reservation.sent_latch_invite,
      booked_as_multiunit_id: reservation.booked_as_multiunit_id,
      apt_codes: reservation.apt_codes,
      addons: addons.map((addon: any) => ({
        id: addon.id,
        serviceId: addon.service_id,
        serviceName: addon.service_name,
        cost: addon.cost,
        charged: addon.charged,
        owed: addon.owed,
        dueDate: addon.due_date,
        serviceDetails: addon.service_details,
      })),
      user: {
        user_id: reservation.user_id,
        id_verified_user: reservation.id_verified_user,
        is_banned: reservation.is_banned === 1,
        user_notes: reservation.user_notes,
        conversation_summary: reservation.conversation_summary,
        conversation_summary_update_date:
          reservation.conversation_summary_update_date,
        forewarn_problem_keys: reservation.forewarn_problem_keys,
        is_friends_family: reservation.is_friends_family,
        forewarn_gpt_summary: reservation.forewarn_gpt_summary,
        background_check_results: parsedBackgroundCheck,
        iata: reservation.IATA,
      },
      review,
      feedbackForm: {
        id: reservation.id,
        reservation_id: reservation.reservation_id,
        key_fob_reminder:
          reservation.key_fob_reminder === 1 ||
          reservation.key_fob_reminder === '1',
        has_additional_feedback:
          reservation.has_additional_feedback === 1 ||
          reservation.has_additional_feedback === '1',
        overall_stay: reservation.overall_stay,
        checkin: reservation.checkin,
        mattress: reservation.mattress,
        cleanliness: reservation.cleanliness,
        additional_thoughts: reservation.additional_thoughts,
        submission_date: reservation.submission_date,
        additional_thoughts_sentiment:
          reservation.additional_thoughts_sentiment,
      },
      miniCalendar,
      logs: logsResult,
      relatedReservations,
      requirements: {
        checked_in_required: reservation.checked_in_required === 1,
        id_verified_user_required: reservation.id_verified_user_required === 1,
        payment_link_required: reservation.payment_link_required === 1,
        incidental_payment_method_required:
          reservation.incidental_payment_method_required === 1,
      },
      requirementsCompleted: {
        checked_in: reservation.checked_in == 1,
        id_verified_user: reservation.id_verified_user == 1,
        payment_link: reservation.payment_link == 1,
        incidental_payment_method: reservation.incidental_payment_method == 1,
      },
      reservationFlags: {
        early_checkin: reservation.early_checkin == 1,
        late_checkout: reservation.late_checkout == 1,
        has_pet: reservation.has_pet == 1,
        checked_out: reservation.checked_out == 1,
        sms_opt_out_user: reservation.sms_opt_out_user == 1,
        portal_farewell: reservation.portal_farewell == 1,
        portal_arrived: reservation.portal_arrived == 1,
        show_billing_portal_options:
          reservation.show_billing_portal_options == 1,
        booked_on_behalf_of: reservation.booked_on_behalf_of == 1,
        vrbo_fee_waived: reservation.vrbo_fee_waived == 1,
        locked_unit_assignment: reservation.locked_unit_assignment == 1,
        cancellation_fee_refund_approval:
          reservation.cancellation_fee_refund_approval == 1,
      },
      additionalGuests,
    };
  }

  async getReservationPayments(
    reservationId: string,
  ): Promise<ReservationPaymentsResponseDto> {
    const rows = await this.dataSource.query(
      `
      SELECT 
        payment_id,
        status,
        amount,
        amount_refunded,
        net_amount,
        processor,
        date_created_payments as date_created
      FROM payments
      WHERE reservation_id = ?
      ORDER BY date_created_payments DESC
      `,
      [reservationId],
    );

    const byStatus: Record<
      string,
      { items: Array<any>; sum_amount: number; sum_net_amount: number }
    > = {};
    let succeededSum = 0;
    let failedSum = 0;
    let succeededNetSum = 0;
    let failedNetSum = 0;
    for (const row of rows) {
      const status = (row.status || '').toString().toLowerCase();
      if (!byStatus[status])
        byStatus[status] = { items: [], sum_amount: 0, sum_net_amount: 0 };
      byStatus[status].items.push(row);
      const amt = Number(Number(row.amount).toFixed(2)) || 0;
      const netAmt = Number(Number(row.net_amount).toFixed(2)) || 0;
      byStatus[status].sum_amount = Number(
        (byStatus[status].sum_amount + amt).toFixed(2),
      );
      byStatus[status].sum_net_amount = Number(
        (byStatus[status].sum_net_amount + netAmt).toFixed(2),
      );
      if (status === 'succeeded') {
        succeededSum = Number((succeededSum + amt).toFixed(2));
        succeededNetSum = Number((succeededNetSum + netAmt).toFixed(2));
      }
      if (status === 'failed') {
        failedSum = Number((failedSum + amt).toFixed(2));
        failedNetSum = Number((failedNetSum + netAmt).toFixed(2));
      }
    }

    return {
      payments: rows,
      byStatus,
      succeededSum: Number(succeededSum.toFixed(2)),
      failedSum: Number(failedSum.toFixed(2)),
      succeededNetSum: Number(succeededNetSum.toFixed(2)),
      failedNetSum: Number(failedNetSum.toFixed(2)),
    };
  }

  async syncAlreadyPaidToSucceededSum(
    reservationId: string,
    apiKeyId?: string,
  ): Promise<{
    success: boolean;
    reservationId: string;
    previouslyPaid: number;
    newPaidAmount: number;
    succeededSum: number;
  }> {
    // Get payments and calculate sum using NET amount (after fees), not gross amount
    const paymentsRows = await this.dataSource.query(
      `SELECT net_amount FROM payments WHERE reservation_id = ? AND status = 'succeeded'`,
      [reservationId],
    );
    let sum_succeeded = 0;
    for (const row of paymentsRows) {
      const amt = Number(Number(row.net_amount).toFixed(2)) || 0;
      sum_succeeded = Number((sum_succeeded + amt).toFixed(2));
    }

    const [row = { already_paid: 0, status: null, date_to: null }] =
      await this.dataSource.query(
        `SELECT already_paid, reservation_status as status, date_to FROM reservations WHERE reservation_id = ?`,
        [reservationId],
      );

    // Format to 2 decimal places
    const succeededAmount = Number(sum_succeeded.toFixed(2));
    const previousAmount = Number(Number(row.already_paid).toFixed(2));

    // Check if reservation is cancelled - if so, update DB directly, skip RU
    const isCancelled =
      row.status &&
      ['cancelled', 'Cancelled', 'canceled', 'Canceled'].includes(row.status);

    // Check if date_to is in the past
    const isPastDateTo = row.date_to && new Date(row.date_to) < new Date();

    if (isCancelled || isPastDateTo) {
      const reason = isCancelled ? 'cancelled' : 'past date_to';
      // For cancelled reservations or past date_to, update DB directly without RU call
      // Also set sync_with_ru = False
      await this.dataSource.query(
        `UPDATE reservations SET already_paid = ?, sync_with_ru = 0 WHERE reservation_id = ?`,
        [succeededAmount, reservationId],
      );

      return {
        success: true,
        reservationId,
        previouslyPaid: previousAmount,
        newPaidAmount: succeededAmount,
        succeededSum: succeededAmount,
      };
    }

    // For active reservations, use RU update
    const ruResult = await this.ruAlreadyPaidService.updateAlreadyPaidThroughRU(
      reservationId,
      succeededAmount,
      apiKeyId,
      'sync',
      'sync-already-paid-endpoint',
    );

    if (!ruResult.success) {
      throw new Error(ruResult.message);
    }

    return {
      success: true,
      reservationId,
      previouslyPaid: previousAmount,
      newPaidAmount: succeededAmount,
      succeededSum: succeededAmount,
    };
  }

  async updateAlreadyPaidWithChecks(
    reservationId: string,
    amount: number,
    confirm: boolean = false,
    operation?: 'plus' | 'minus',
    apiKeyId?: string,
  ): Promise<{
    success: boolean;
    reservationId: string;
    previouslyPaid?: number;
    newPaidAmount?: number;
    requiresConfirmation?: boolean;
    message?: string;
    succeededSum?: number;
  }> {
    const parsedAmount = Number(Number(amount).toFixed(2)) || 0;

    // Get payments and calculate sum using same method as getReservationPayments
    const paymentsRows = await this.dataSource.query(
      `SELECT amount FROM payments WHERE reservation_id = ? AND status = 'succeeded'`,
      [reservationId],
    );
    let sum_succeeded = 0;
    for (const row of paymentsRows) {
      const amt = Number(Number(row.amount).toFixed(2)) || 0;
      sum_succeeded = Number((sum_succeeded + amt).toFixed(2));
    }

    const [
      resRow = {
        already_paid: 0,
        client_price: 0,
        date_from: '',
        date_to: '',
        multiunit_id: '',
        res_apa_id: null,
      },
    ] = await this.dataSource.query(
      `SELECT already_paid, client_price, date_from, date_to, multiunit_id, res_apa_id FROM reservations WHERE reservation_id = ?`,
      [reservationId],
    );

    // Format all amounts to 2 decimal places
    const currentAlreadyPaid =
      Number(Number(resRow.already_paid).toFixed(2)) || 0;
    const clientPrice = Number(Number(resRow.client_price).toFixed(2)) || 0;
    const succeededSum = Number(sum_succeeded.toFixed(2)) || 0;

    // Support delta operations (+/-) from UI
    let targetAlreadyPaid = parsedAmount;
    if (operation === 'plus')
      targetAlreadyPaid = currentAlreadyPaid + parsedAmount;
    if (operation === 'minus')
      targetAlreadyPaid = currentAlreadyPaid - parsedAmount;

    // Format target to 2 decimal places
    targetAlreadyPaid = Number(targetAlreadyPaid.toFixed(2));

    // Snap to client_price when very close (within 0.01)
    if (Math.abs(targetAlreadyPaid - clientPrice) < 0.01) {
      targetAlreadyPaid = clientPrice;
    }

    // Basic validation - only check if negative (allow greater than client_price)
    if (targetAlreadyPaid < 0) {
      try {
        await this.sendAdminApiLog(
          'reservation',
          reservationId,
          'already_paid_update_failed',
          {
            operation: 'update',
            reason: 'negative_amount',
            targetAlreadyPaid,
            clientPrice,
          },
        );
      } catch {}
      return {
        success: false,
        reservationId,
        requiresConfirmation: false,
        message: 'Already paid amount cannot be negative',
      };
    }

    // Warning messages (informational only, doesn't block)
    let warningMsg = '';
    const lessThanSucceeded = targetAlreadyPaid < succeededSum;
    if (targetAlreadyPaid > succeededSum) {
      warningMsg = `Already paid (${targetAlreadyPaid}) is greater than sum of succeeded payments (${succeededSum}).`;
    } else if (lessThanSucceeded) {
      warningMsg = `Already paid (${targetAlreadyPaid}) is less than sum of succeeded payments (${succeededSum}).`;
    }

    // FIXED: Use centralized RU service instead of direct modification
    const ruResult = await this.ruAlreadyPaidService.updateAlreadyPaidThroughRU(
      reservationId,
      targetAlreadyPaid,
      apiKeyId,
      'update',
      'reservation-edit-page',
    );

    // DB will be updated by RU webhook or fallback logic
    return {
      success: ruResult.success,
      reservationId,
      previouslyPaid: currentAlreadyPaid,
      newPaidAmount: targetAlreadyPaid,
      succeededSum: succeededSum,
      message: warningMsg
        ? `${warningMsg} ${ruResult.message || ''}`.trim()
        : ruResult.message,
    };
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
      // ignore logging failures
    }
  }

  private async getMiniCalendar(reservationId: string) {
    const query = `
      SELECT 
        r.property_id,
        r.date_from AS checkin_date,
        r.date_to AS checkout_date,
        r.reservation_id,
        r.name,
        r.sur_name,
        r.email,
        r.phone,
        r.channel_name,
        r.number_of_guests,
        r.ru_price,
        r.client_price,
        r.already_paid
      FROM reservations r
      WHERE r.reservation_status = 'active'
        AND (r.date_from <= CURDATE() + INTERVAL 1 DAY AND r.date_to >= CURDATE() - INTERVAL 1 DAY)
        AND r.multiunit_id = (
          SELECT multiunit_id FROM reservations WHERE reservation_id = ?
        )
      ORDER BY r.date_from ASC
    `;

    const rows = await this.dataSource.query(query, [reservationId]);
    return rows.map((r: any) => ({
      propertyId: r.property_id,
      checkin: r.checkin_date,
      checkout: r.checkout_date,
      reservationId: r.reservation_id,
      name: `${r.name} ${r.sur_name}`,
      email: r.email,
      phone: r.phone,
      guests: r.number_of_guests,
      channel: r.channel_name,
      ru_price: r.ru_price,
      client_price: r.client_price,
      already_paid: r.already_paid,
    }));
  }

  async getEditReservationData(reservationId: string) {
    const query = `
    SELECT r.*, u.*, pr.*, ma.*
    FROM reservations r
    LEFT JOIN users u ON r.user_id = u.user_id
    LEFT JOIN perm_res pr ON r.reservation_id = pr.reservation_id
    LEFT JOIN multiunit_attributes ma ON r.multiunit_id = ma.multiunit_id
    WHERE r.reservation_id = ?
    LIMIT 1
  `;

    const result = await this.dataSource.query(query, [reservationId]);
    if (!result.length) throw new NotFoundException('Reservation not found');
    const reservation = result[0];

    if ('booked_on_behalf_of' in reservation) {
      reservation.booked_on_behalf_of =
        reservation.booked_on_behalf_of === '1' ||
        reservation.booked_on_behalf_of === 1;
    }

    const aptQuery = `
    SELECT * FROM apartment_attributes WHERE internal_name = ?
  `;
    const aptQueryResult = await this.dataSource.query(aptQuery, [
      reservation.property_id,
    ]);
    if (aptQueryResult[0]) {
      Object.assign(reservation, aptQueryResult[0]);
    }
    const unitsQuery = `SELECT internal_name FROM apartment_attributes`;
    const unitResults = await this.dataSource.query(unitsQuery);
    reservation.available_internal_names = unitResults
      .map((row) => row.internal_name)
      .filter(Boolean);

    const unitIdsQuery = `
    SELECT internal_name 
    FROM apartment_attributes 
    WHERE multiunit_id = ? 
      AND internal_name IS NOT NULL 
    ORDER BY internal_name ASC
  `;
    const allUnitResults = await this.dataSource.query(unitIdsQuery, [
      reservation.multiunit_id,
    ]);

    reservation.unit_ids = allUnitResults
      .map((row) => row.internal_name)
      .filter(Boolean);
    return reservation;
  }

  async updateReservation(reservationId: string, dto: EditReservationDto) {
    const queries: string[] = [];
    const parameters: any[] = [];

    // reservations table
    queries.push(`
      UPDATE reservations SET
        guest_email = ?,
        channel_name = ?,
        vehicle_type = ?,
        preferred_unit = ?,
        cancellation_fee_manual = ?,
        cancellation_fee_approval_date = ?,
        parking_spot_number = ?,
        access_code = ?,
        access_buzzer_mode = ?,
        autohost_reservation_id = ?,
        show_unit_number = ?,
        apt_wifi = ?,
        apt_wifi_passwd = ?,
        apt_codes = ?,
        company_name = ?,
        pet_type = ?,
        company_tax_id = ?,
        notes = ?,
        guest_had_issue = ?
      WHERE reservation_id = ?
    `);

    parameters.push(
      dto.guest_email,
      dto.channel_name,
      dto.vehicle_type,
      dto.preferred_unit,
      dto.cancellation_fee_manual,
      dto.cancellation_fee_approval_date,
      dto.parking_spot_number,
      dto.access_code,
      dto.access_buzzer_mode,
      dto.autohost_reservation_id,
      dto.show_unit_number,
      dto.apt_wifi,
      dto.apt_wifi_passwd,
      dto.apt_codes,
      dto.company_name,
      dto.pet_type,
      dto.hyatus_screening_approved,
      dto.company_tax_id,
      dto.notes,
      dto.guest_had_issue,
      reservationId,
    );

    // perm_res table
    queries.push(`
      UPDATE perm_res SET
        checked_in_required = ?,
        id_verified_user_required = ?,
        selfie_id_required = ?,
        selfie_id_completed = ?,
        id_verified_submitted = ?,
        jotform_required = ?,
        sms_opt_out_user = ?,
        booked_on_behalf_of = ?,
        late_checkout = ?,
        payment_link = ?,
        payment_link_required = ?,
        incidental_payment_method = ?,
        incidental_payment_method_required = ?,
        autohost_required = ?,
        autohost_completed = ?,
        portal_arrived = ?,
        portal_farewell = ?,
        checked_out = ?,
        locked_unit_assignment = ?,
        show_billing_portal_options = ?,
        early_checkin = ?,
        jotform_completed = ?,
        hyatus_screening_approved = ?
      WHERE reservation_id = ?
    `);

    parameters.push(
      dto.checked_in_required,
      dto.id_verified_user_required,
      dto.selfie_id_required,
      dto.selfie_id_completed,
      dto.id_verified_submitted,
      dto.jotform_required,
      dto.sms_opt_out_user,
      dto.booked_on_behalf_of,
      dto.late_checkout,
      dto.payment_link,
      dto.payment_link_required,
      dto.incidental_payment_method,
      dto.incidental_payment_method_required,
      dto.autohost_required,
      dto.autohost_completed,
      dto.portal_arrived,
      dto.portal_farewell,
      dto.checked_out,
      dto.locked_unit_assignment,
      dto.show_billing_portal_options,
      dto.early_checkin,
      dto.jotform_completed,
      reservationId,
    );

    // users table
    queries.push(`
      UPDATE users SET
        id_verified_user = ?,
        is_banned = ?,
        user_notes = ?
      WHERE user_id = ?
    `);
    parameters.push(
      dto.id_verified_user,
      dto.is_banned,
      dto.user_notes,
      dto.user_id,
    );

    // apartment_attributes - Get current values for logging
    const [currentAptAttrs] = await this.dataSource.query(
      `SELECT apt_ready, trash_room_instructions, elevator_instructions, parking_instructions, 
              parking_garage_level, parcel_pending_package_room, parcel_pending_apt_exception, 
              parcel_pending_apt_exception_reason, fortress, show_admin_portal, internal_name
       FROM apartment_attributes WHERE multiunit_id = ? LIMIT 1`,
      [dto.multiunit_id],
    );

    queries.push(`
      UPDATE apartment_attributes SET
        apt_ready = ?,
        trash_room_instructions = ?,
        elevator_instructions = ?,
        parking_instructions = ?,
        parking_garage_level = ?,
        parcel_pending_package_room = ?,
        parcel_pending_apt_exception = ?,
        parcel_pending_apt_exception_reason = ?,
        fortress = ?,
        show_admin_portal = ?
      WHERE multiunit_id = ?
    `);

    parameters.push(
      dto.apt_ready,
      dto.trash_room_instructions,
      dto.elevator_instructions,
      dto.parking_instructions,
      dto.parking_garage_level,
      dto.parcel_pending_package_room,
      dto.parcel_pending_apt_exception,
      dto.parcel_pending_apt_exception_reason,
      dto.fortress,
      dto.show_admin_portal,
      dto.multiunit_id,
    );

    // Log apartment attributes changes if current data exists
    if (currentAptAttrs) {
      const aptAttrChanges = {
        apt_ready: { old: currentAptAttrs.apt_ready, new: dto.apt_ready },
        trash_room_instructions: {
          old: currentAptAttrs.trash_room_instructions,
          new: dto.trash_room_instructions,
        },
        elevator_instructions: {
          old: currentAptAttrs.elevator_instructions,
          new: dto.elevator_instructions,
        },
        parking_instructions: {
          old: currentAptAttrs.parking_instructions,
          new: dto.parking_instructions,
        },
        parking_garage_level: {
          old: currentAptAttrs.parking_garage_level,
          new: dto.parking_garage_level,
        },
        parcel_pending_package_room: {
          old: currentAptAttrs.parcel_pending_package_room,
          new: dto.parcel_pending_package_room,
        },
        parcel_pending_apt_exception: {
          old: currentAptAttrs.parcel_pending_apt_exception,
          new: dto.parcel_pending_apt_exception,
        },
        parcel_pending_apt_exception_reason: {
          old: currentAptAttrs.parcel_pending_apt_exception_reason,
          new: dto.parcel_pending_apt_exception_reason,
        },
        fortress: { old: currentAptAttrs.fortress, new: dto.fortress },
        show_admin_portal: {
          old: currentAptAttrs.show_admin_portal,
          new: dto.show_admin_portal,
        },
      };

      // Log only fields that actually changed
      for (const [field, values] of Object.entries(aptAttrChanges)) {
        if (values.old !== values.new) {
          await this.logApartmentAttributeChange(
            currentAptAttrs.internal_name,
            field,
            values.old,
            values.new,
            'zendesk_reservation_details_service_bulk_update',
            reservationId,
          );
        }
      }
    }

    // execute all updates
    for (let i = 0, paramIndex = 0; i < queries.length; i++) {
      const q = queries[i];
      const qParamCount = (q.match(/\?/g) || []).length;
      const qParams = parameters.slice(paramIndex, paramIndex + qParamCount);
      paramIndex += qParamCount;
      await this.dataSource.query(q, qParams);
    }

    return { success: true };
  }

  async updateReservationField(
    reservationId: string,
    body: { table: string; field: string; value: any; user_id?: string },
  ) {
    const { table, field, value } = body;
    const allowedTables = [
      'reservations',
      'perm_res',
      'users',
      'apartment_attributes',
      'multiunit_attributes',
    ];
    if (!allowedTables.includes(table))
      throw new BadRequestException('Invalid table');

    let query: string;
    let params: any[];

    // Get current autohost_required value before update
    let shouldTriggerWebhook = false;
    if (field === 'autohost_required' && value !== undefined) {
      const currentDataQuery = `SELECT autohost_required FROM perm_res WHERE reservation_id = ?`;
      const currentResult = await this.dataSource.query(currentDataQuery, [
        reservationId,
      ]);
      const currentAutohostRequired = currentResult[0]?.autohost_required;

      // Check if autohost_required is being changed from false/null to true
      if (!currentAutohostRequired && value) {
        shouldTriggerWebhook = true;
      }
    }

    // Check if property_id is being changed
    let shouldTriggerPropertyWebhook = false;
    let oldPropertyId = null;
    if (field === 'property_id' && value !== undefined) {
      const currentPropertyQuery = `SELECT property_id FROM reservations WHERE reservation_id = ?`;
      const currentPropertyResult = await this.dataSource.query(
        currentPropertyQuery,
        [reservationId],
      );
      oldPropertyId = currentPropertyResult[0]?.property_id;

      // Check if property_id is actually changing
      if (oldPropertyId !== value) {
        shouldTriggerPropertyWebhook = true;
      }
    }

    if (table === 'users') {
      if (!body.user_id) throw new BadRequestException('Missing user_id');
      query = `UPDATE users SET ${field} = ? WHERE user_id = ? LIMIT 1`;
      params = [value, body.user_id];
    } else if (table === 'apartment_attributes') {
      // Lookup property_id from reservations to get internal_name
      const [reservation] = await this.dataSource.query(
        `SELECT property_id FROM reservations WHERE reservation_id = ? LIMIT 1`,
        [reservationId],
      );

      if (!reservation?.property_id)
        throw new BadRequestException(
          'Invalid reservation or missing property_id',
        );

      // Get current value before update for logging
      const [currentData] = await this.dataSource.query(
        `SELECT ${field} FROM apartment_attributes WHERE internal_name = ? LIMIT 1`,
        [reservation.property_id],
      );
      const oldValue = currentData?.[field];

      query = `UPDATE apartment_attributes SET ${field} = ? WHERE internal_name = ? LIMIT 1`;
      params = [value, reservation.property_id];

      // Log the apartment attributes change
      await this.logApartmentAttributeChange(
        reservation.property_id,
        field,
        oldValue,
        value,
        'zendesk_reservation_details_service',
        reservationId,
      );
    } else if (table === 'multiunit_attributes') {
      // Lookup multiunit_id from reservations to get internal_name
      const [reservation] = await this.dataSource.query(
        `SELECT multiunit_id FROM reservations WHERE reservation_id = ? LIMIT 1`,
        [reservationId],
      );

      if (!reservation?.multiunit_id)
        throw new BadRequestException(
          'Invalid reservation or missing property_id',
        );

      query = `UPDATE multiunit_attributes SET ${field} = ? WHERE multiunit_id = ? LIMIT 1`;
      params = [value, reservation.multiunit_id];
    } else {
      // For reservations or perm_res
      if (table === 'reservations') {
        query = `UPDATE reservations SET ${field} = ?, last_mod = NOW(), last_modified_res_cols = NOW() WHERE reservation_id = ? LIMIT 1`;
        params = [value, reservationId];
      } else {
        query = `UPDATE perm_res SET ${field} = ? WHERE reservation_id = ? LIMIT 1`;
        params = [value, reservationId];
      }
    }

    await this.dataSource.query(query, params);

    // Trigger webhook if autohost_required was changed from false to true
    if (shouldTriggerWebhook) {
      try {
        const webhookUrl =
          'https://a10o8t0dk2.execute-api.us-east-1.amazonaws.com/dev/autohost/add-specific-res-data';
        const payload = { reservation_id: reservationId };

        const res = await firstValueFrom(
          this.httpService.post(webhookUrl, payload, {
            headers: {
              'Content-Type': 'application/json',
            },
          }),
        );
      } catch (error) {
        // Log error but don't fail the update operation
        console.error('Failed to trigger autohost webhook:', error);
      }
    }

    // Trigger webhook and save log if property_id was changed
    if (shouldTriggerPropertyWebhook) {
      try {
        // Call the syncing webhook (GPT Pricing)
        await this.reservationModificationService.callHyatusSyncingWebhook(
          reservationId,
        );
        // Save log entry
        const logPayload = {
          key_type: 'reservation',
          key: reservationId,
          log_type: 'unit_assignment',
          data: JSON.stringify({
            new_property_id: value,
            old_property_id: oldPropertyId,
          }),
        };

        const logQuery = `INSERT INTO logs (key_type, \`key\`, log_type, data, date) VALUES (?, ?, ?, ?, NOW())`;
        await this.dataSource.query(logQuery, [
          logPayload.key_type,
          logPayload.key,
          logPayload.log_type,
          logPayload.data,
        ]);
      } catch (error) {
        // Log error but don't fail the update operation
        console.error(
          'Failed to trigger property change webhook or save log:',
          error,
        );
      }
    }
    return { success: true };
  }

  /**
   * Log apartment attribute changes
   */
  private async logApartmentAttributeChange(
    internalName: string,
    field: string,
    oldValue: any,
    newValue: any,
    source: string,
    reservationId?: string,
  ) {
    try {
      const logData = {
        internal_name: internalName,
        field: field,
        old_value: oldValue,
        new_value: newValue,
        source: source,
        reservation_id: reservationId || null,
        timestamp: new Date().toISOString(),
      };

      const logQuery = `
        INSERT INTO logs (key_type, \`key\`, log_type, data, date) 
        VALUES (?, ?, ?, ?, NOW())
      `;

      await this.dataSource.query(logQuery, [
        'apartment_attributes',
        internalName,
        'field_update',
        JSON.stringify(logData),
      ]);
    } catch (error) {
      // Log error but don't fail the update operation
      console.error('Failed to log apartment attribute change:', error);
    }
  }

  // Additional Guest Management Methods
  async getAdditionalGuests(
    reservationId: string,
  ): Promise<AdditionalGuestResponseDto[]> {
    const query = `
      SELECT id, reservation_id, name, sur_name, email, phone, is_primary_guest, is_remote_leased_by
      FROM additional_guests
      WHERE reservation_id = ?
      ORDER BY is_primary_guest DESC, id ASC
    `;

    const guests = await this.dataSource.query(query, [reservationId]);
    return guests.map((guest) => ({
      ...guest,
      is_primary_guest:
        guest.is_primary_guest === 1 || guest.is_primary_guest === '1',
      is_remote_leased_by:
        guest.is_remote_leased_by === 1 || guest.is_remote_leased_by === '1',
    }));
  }

  async addAdditionalGuest(
    reservationId: string,
    guestData: CreateAdditionalGuestDto,
  ): Promise<AdditionalGuestResponseDto> {
    // Check if reservation exists
    const reservationCheck = await this.dataSource.query(
      'SELECT reservation_id FROM reservations WHERE reservation_id = ? LIMIT 1',
      [reservationId],
    );

    if (!reservationCheck.length) {
      throw new NotFoundException('Reservation not found');
    }

    // Implement exclusive logic: is_primary_guest and is_remote_leased_by cannot both be true
    if (guestData.is_primary_guest && guestData.is_remote_leased_by) {
      throw new BadRequestException(
        'A guest cannot be both primary guest and remote lessee',
      );
    }

    // If this is being set as primary guest, unset any existing primary guest and remote leased by
    if (guestData.is_primary_guest) {
      await this.dataSource.query(
        'UPDATE additional_guests SET is_primary_guest = 0 WHERE reservation_id = ?',
        [reservationId],
      );
    }

    // If this is being set as remote leased by, unset any existing remote leased by and primary guest
    if (guestData.is_remote_leased_by) {
      await this.dataSource.query(
        'UPDATE additional_guests SET is_remote_leased_by = 0 WHERE reservation_id = ?',
        [reservationId],
      );
    }

    const insertQuery = `
      INSERT INTO additional_guests (reservation_id, name, sur_name, email, phone, is_primary_guest, is_remote_leased_by)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `;

    const result = await this.dataSource.query(insertQuery, [
      reservationId,
      guestData.name,
      guestData.sur_name,
      guestData.email || null,
      guestData.phone || null,
      guestData.is_primary_guest ? 1 : 0,
      guestData.is_remote_leased_by ? 1 : 0,
    ]);

    // Return the created guest
    const createdGuest = await this.dataSource.query(
      'SELECT id, reservation_id, name, sur_name, email, phone, is_primary_guest, is_remote_leased_by FROM additional_guests WHERE id = ?',
      [result.insertId],
    );

    return {
      ...createdGuest[0],
      is_primary_guest:
        createdGuest[0].is_primary_guest === 1 ||
        createdGuest[0].is_primary_guest === '1',
      is_remote_leased_by:
        createdGuest[0].is_remote_leased_by === 1 ||
        createdGuest[0].is_remote_leased_by === '1',
    };
  }

  async updateAdditionalGuest(
    reservationId: string,
    guestId: number,
    guestData: UpdateAdditionalGuestDto,
  ): Promise<AdditionalGuestResponseDto> {
    // Check if guest exists and belongs to the reservation
    const existingGuest = await this.dataSource.query(
      'SELECT id FROM additional_guests WHERE id = ? AND reservation_id = ? LIMIT 1',
      [guestId, reservationId],
    );

    if (!existingGuest.length) {
      throw new NotFoundException('Additional guest not found');
    }

    // Implement exclusive logic: is_primary_guest and is_remote_leased_by cannot both be true
    if (guestData.is_primary_guest && guestData.is_remote_leased_by) {
      throw new BadRequestException(
        'A guest cannot be both primary guest and remote lessee',
      );
    }

    // If this is being set as primary guest, unset any existing primary guest and remote leased by
    if (guestData.is_primary_guest) {
      await this.dataSource.query(
        'UPDATE additional_guests SET is_primary_guest = 0 WHERE reservation_id = ? AND id != ?',
        [reservationId, guestId],
      );
    }

    // If this is being set as remote leased by, unset any existing remote leased by and primary guest
    if (guestData.is_remote_leased_by) {
      await this.dataSource.query(
        'UPDATE additional_guests SET is_remote_leased_by = 0 WHERE reservation_id = ? AND id != ?',
        [reservationId, guestId],
      );
    }

    // Build dynamic update query
    const updateFields: string[] = [];
    const updateValues: any[] = [];

    if (guestData.name !== undefined) {
      updateFields.push('name = ?');
      updateValues.push(guestData.name);
    }
    if (guestData.sur_name !== undefined) {
      updateFields.push('sur_name = ?');
      updateValues.push(guestData.sur_name);
    }
    if (guestData.email !== undefined) {
      updateFields.push('email = ?');
      updateValues.push(guestData.email);
    }
    if (guestData.phone !== undefined) {
      updateFields.push('phone = ?');
      updateValues.push(guestData.phone);
    }
    if (guestData.is_primary_guest !== undefined) {
      updateFields.push('is_primary_guest = ?');
      updateValues.push(guestData.is_primary_guest ? 1 : 0);
    }
    if (guestData.is_remote_leased_by !== undefined) {
      updateFields.push('is_remote_leased_by = ?');
      updateValues.push(guestData.is_remote_leased_by ? 1 : 0);
    }

    if (updateFields.length === 0) {
      throw new BadRequestException('No fields to update');
    }

    const updateQuery = `UPDATE additional_guests SET ${updateFields.join(', ')} WHERE id = ? AND reservation_id = ?`;
    updateValues.push(guestId, reservationId);

    await this.dataSource.query(updateQuery, updateValues);

    // Return the updated guest
    const updatedGuest = await this.dataSource.query(
      'SELECT id, reservation_id, name, sur_name, email, phone, is_primary_guest, is_remote_leased_by FROM additional_guests WHERE id = ?',
      [guestId],
    );

    return {
      ...updatedGuest[0],
      is_primary_guest:
        updatedGuest[0].is_primary_guest === 1 ||
        updatedGuest[0].is_primary_guest === '1',
      is_remote_leased_by:
        updatedGuest[0].is_remote_leased_by === 1 ||
        updatedGuest[0].is_remote_leased_by === '1',
    };
  }

  async removeAdditionalGuest(
    reservationId: string,
    guestId: number,
  ): Promise<{ success: boolean }> {
    // Check if guest exists and belongs to the reservation
    const existingGuest = await this.dataSource.query(
      'SELECT id FROM additional_guests WHERE id = ? AND reservation_id = ? LIMIT 1',
      [guestId, reservationId],
    );

    if (!existingGuest.length) {
      throw new NotFoundException('Additional guest not found');
    }

    await this.dataSource.query(
      'DELETE FROM additional_guests WHERE id = ? AND reservation_id = ?',
      [guestId, reservationId],
    );

    return { success: true };
  }

  async getReservationsByUserId(userId: number | string): Promise<any[]> {
    if (!userId) {
      throw new BadRequestException('Missing userId');
    }

    const query = `
      SELECT 
        r.reservation_id, 
        r.date_from, 
        r.date_to, 
        r.reservation_status,
        aa.building,
        aa.internal_name
      FROM reservations r
      INNER JOIN apartment_attributes aa ON r.property_id = aa.internal_name
      WHERE r.user_id = ?
    `;

    const rows = await this.dataSource.query(query, [userId]);

    return rows;
  }
}
