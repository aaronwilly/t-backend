import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ApikeyService } from 'src/apikey/apikey.service';
import { Listing, ListingDocument } from './schemas/listing.schema';
import { Model } from 'mongoose';
import { Reservation, ReservationDocument } from './schemas/reservation.schema';
import {
  ApiKey,
  ApiKeyDocument,
  ApiKeyNames,
} from 'src/apikey/schemas/apikey.schema';
import { User, UserDocument } from 'src/users/schemas/user.schema';
import { GuestyService } from './connectorServices/guesty.service';
import {
  CompetitorListing,
  CompetitorListingDocument,
} from './schemas/competitor-listing.schema';
import { HostawayService } from './connectorServices/hostaway.service';
import {
  RankHistory,
  RankHistoryDocument,
} from './schemas/rank-history.schema';
import { RentalsUnitedService } from './connectorServices/rentalsUnited.service';
import { Log, LogDocument } from './schemas/logs.schema';
import { parseStringPromise } from 'xml2js';
import * as moment from 'moment';
import { firstValueFrom } from 'rxjs';
import { HttpService } from '@nestjs/axios';

@Injectable()
export class FetchListingAvailabilityService {
  constructor(
    private apikeyService: ApikeyService,
    private guestyService: GuestyService,
    @InjectModel(Listing.name, 'listings')
    private listingModel: Model<ListingDocument>,
    @InjectModel(Reservation.name, 'listings')
    private reservationModel: Model<ReservationDocument>,
    @InjectModel(ApiKey.name, 'listings')
    private apiKeyModel: Model<ApiKeyDocument>,
    @InjectModel(User.name, 'listings')
    private userModel: Model<UserDocument>,
    @InjectModel(CompetitorListing.name, 'listings')
    private competitorListingModel: Model<CompetitorListingDocument>,
    private hostawayService: HostawayService,
    @InjectModel(RankHistory.name, 'listings')
    private rankHistoryModel: Model<RankHistoryDocument>,
    private rentalsUnitedService: RentalsUnitedService,
    @InjectModel(Log.name, 'listings')
    private logModel: Model<LogDocument>,
    private httpService: HttpService,
  ) {}

  /**
   * Fetches listing availability from Guesty API
   * @param listingId The external listing ID
   * @param searchMonths Number of months to search (default: 3)
   * @returns A map of dates with availability information
   */
  async fetchListingAvailability(
    listingId: string,
    searchMonths: number = 3,
  ): Promise<
    Map<
      string,
      {
        minNights: number;
        price: number;
        allotment?: number;
        isBasePrice?: boolean;
        reservationId?: string;
      }
    >
  > {
    const startDate = moment().format('YYYY-MM-DD');
    const endDate = moment().add(searchMonths, 'months').format('YYYY-MM-DD');

    // Convert calendar array to availability map for easier processing
    const availabilityMap = new Map<
      string,
      {
        minNights: number;
        price: number;
        allotment?: number;
        isBasePrice?: boolean;
        reservationId?: string;
      }
    >();

    try {
      // Fetch listing with apiKey details
      const listing = await this.listingModel
        .findOne({ externalListingId: listingId })
        .populate('apiKey')
        .exec();

      if (!listing) {
        throw new Error(
          `No listing found with externalListingId: ${listingId}`,
        );
      }

      const apiKey = listing.apiKey as ApiKey;

      if (apiKey.name === ApiKeyNames.Guesty) {
        if (!apiKey?.guestyApiToken) {
          throw new Error('No Guesty API token found for this listing');
        }

        const decryptedToken = this.guestyService.decryptToken(
          apiKey.guestyApiToken,
        );

        const response = await this.getGuestyAvailabilityPricing({
          accessToken: decryptedToken,
          listingId,
          startDate: new Date(startDate),
          endDate,
        });

        const calendar = response.data.days;

        calendar.forEach((day) => {
          availabilityMap.set(day.date, {
            minNights: day.minNights || null,
            price: day.price || null,
            allotment: day?.allotment
              ? day?.allotment
              : day?.status === 'available'
                ? 1
                : 0,
            isBasePrice: day.isBasePrice || null,
            reservationId: day.reservationId || null,
          });
        });
      } else if (apiKey.name === ApiKeyNames.Hostaway) {
        if (!apiKey?.hostawayAccessToken) {
          throw new Error('No Hostaway API token found for this listing');
        }
        const decryptedToken = await this.guestyService.getDecryptedToken(
          ApiKeyNames.Hostaway,
          apiKey.hostawayAccessToken,
        );

        const response = await this.getHostawayAvailability({
          accessToken: decryptedToken,
          listingId,
          startDate,
          endDate,
        });

        response.result.forEach((day) => {
          const reservation = day.reservations?.[0]; // get first reservation if exists

          availabilityMap.set(day.date, {
            minNights: day.minimumStay || null,
            price: day.price || null,
            allotment: day?.availableUnitsToSell || 0,
            isBasePrice: null,
            reservationId: reservation ? reservation.reservationId : null, // take reservationId from first reservation
          });
        });
      } else if (apiKey.name === ApiKeyNames.RentalsUnited) {
        if (!apiKey?.rentalsUnitedUsername || !apiKey?.rentalsUnitedPassword) {
          throw new Error(
            'No Rentals United credentials found for this listing',
          );
        }

        const decryptedPassword = await this.guestyService.getDecryptedToken(
          ApiKeyNames.RentalsUnited,
          apiKey.rentalsUnitedPassword,
        );

        // Get availability calendar
        const availabilityResponse = await this.getRentalsUnitedAvailability({
          username: apiKey.rentalsUnitedUsername,
          password: decryptedPassword,
          propertyId: listingId,
          startDate,
          endDate,
        });

        // Get pricing information
        const pricingResponse = await this.getRentalsUnitedPricing({
          username: apiKey.rentalsUnitedUsername,
          password: decryptedPassword,
          propertyId: listingId,
          startDate,
          endDate,
        });

        // Process Rentals United data
        if (availabilityResponse.PropertyCalendar?.CalDay) {
          const calDays = Array.isArray(
            availabilityResponse.PropertyCalendar.CalDay,
          )
            ? availabilityResponse.PropertyCalendar.CalDay
            : [availabilityResponse.PropertyCalendar.CalDay];

          calDays.forEach((day: any) => {
            const date = day.$.Date;
            const minStay = day.MinStay;
            const price = this.findPriceForDate(date, pricingResponse);

            availabilityMap.set(date, {
              minNights: parseInt(minStay) || 1, // Default to 1 if no min stay specified
              price: price || 0, // Default to 0 if no price found
              allotment: parseInt(day.$.Units) || 0,
              isBasePrice: null,
              reservationId: null, // Rentals United doesn't provide reservation IDs in this endpoint
            });
          });
        }
      }
      return availabilityMap;
    } catch (error) {
      // You might want to log the error here using your logModel
      return new Map();
    }
  }

  /**
   * Retrieves availability and pricing data for a specific listing from Guesty API.
   * @param params An object containing the required parameters:
   *   - accessToken: The Guesty access token
   *   - listingId: The ID of the listing
   *   - startDate: The start date in YYYY-MM-DD format
   *   - endDate: The end date in YYYY-MM-DD format
   * @returns {Promise<any>}
   */
  async getGuestyAvailabilityPricing(params: {
    accessToken: string;
    listingId: string;
    startDate: Date;
    endDate: string;
  }): Promise<any> {
    const { accessToken, listingId, startDate, endDate } = params;

    const url = `https://open-api.guesty.com/v1/availability-pricing/api/calendar/listings/${listingId}?includeAllotment=true&startDate=${this.formatDateToYYYYMMDD(startDate)}&endDate=${endDate}`;
    const headers = {
      accept: 'application/json',
      authorization: `Bearer ${accessToken}`,
      'Cache-control': 'no-cache',
    };

    try {
      // Use fetchWithRetry instead of firstValueFrom
      return await this.guestyService.fetchWithRetry(
        url,
        headers,
        5,
        5000,
        false,
      );
    } catch (error) {
      throw new BadRequestException(
        'Failed to retrieve availability and pricing data from Guesty.',
      );
    }
  }

  private formatDateToYYYYMMDD(date: Date): string {
    return moment(date).format('YYYY-MM-DD');
  }

  /**
   * Retrieves availability data from Hostaway API
   * @param params
   * @returns Array of calendar day objects
   */
  async getHostawayAvailability(params: {
    accessToken: string;
    listingId: string;
    startDate: string;
    endDate: string;
  }): Promise<{
    result: Array<{
      date: string;
      isAvailable: number;
      minimumStay: number;
      availableUnitsToSell: number;
      price: number;
      reservations?: Array<{
        reservationId: string;
      }>;
    }>;
  }> {
    const { accessToken, listingId, startDate, endDate } = params;

    const url = `https://api.hostaway.com/v1/listings/${listingId}/calendar?startDate=${startDate}&endDate=${endDate}&includeResources=1`;
    const headers = {
      Authorization: `Bearer ${accessToken}`,
      'Cache-control': 'no-cache',
      Accept: 'application/json',
    };

    try {
      return await this.guestyService.fetchWithRetry(
        url,
        headers,
        5, // retry attempts
        5000, // delay between retries (ms)
        false, // don't include raw response
      );
    } catch (error) {
      throw new BadRequestException(
        'Failed to retrieve availability data from Hostaway.',
      );
    }
  }

  // /**
  //  * Finds the minimum stay for a specific date from Rentals United min stay response
  //  * @param date The date to check (YYYY-MM-DD format)
  //  * @param minStayResponse The parsed min stay response
  //  * @returns The minimum stay value or null if not found
  //  */
  // private findMinStayForDate(
  //   date: string,
  //   minStayResponse: any,
  // ): string | null {
  //   if (!minStayResponse.PropertyMinStay?.MinStay) return null;

  //   const minStays = Array.isArray(minStayResponse.PropertyMinStay.MinStay)
  //     ? minStayResponse.PropertyMinStay.MinStay
  //     : [minStayResponse.PropertyMinStay.MinStay];

  //   for (const minStay of minStays) {
  //     const dateFrom = minStay.$.DateFrom;
  //     const dateTo = minStay.$.DateTo;
  //     if (date >= dateFrom && date <= dateTo) {
  //       return minStay._;
  //     }
  //   }
  //   return null;
  // }

  /**
   * Finds the price for a specific date from Rentals United pricing response
   * @param date The date to check (YYYY-MM-DD format)
   * @param pricingResponse The parsed pricing response
   * @returns The price value or null if not found
   */
  private findPriceForDate(date: string, pricingResponse: any): number | null {
    if (!pricingResponse.Prices?.Season) return null;

    const seasons = Array.isArray(pricingResponse.Prices.Season)
      ? pricingResponse.Prices.Season
      : [pricingResponse.Prices.Season];

    for (const season of seasons) {
      const dateFrom = season.$.DateFrom;
      const dateTo = season.$.DateTo;
      if (date >= dateFrom && date <= dateTo) {
        return parseFloat(season.Price) || null;
      }
    }
    return null;
  }

  /**
   * Retrieves availability calendar from Rentals United API
   * @param params An object containing the required parameters:
   *   - username: Rentals United username
   *   - password: Rentals United password
   *   - propertyId: The ID of the property
   *   - startDate: The start date in YYYY-MM-DD format
   *   - endDate: The end date in YYYY-MM-DD format
   * @returns Parsed XML response as JSON
   */
  async getRentalsUnitedAvailability(params: {
    username: string;
    password: string;
    propertyId: string;
    startDate: string;
    endDate: string;
  }): Promise<any> {
    const { username, password, propertyId, startDate, endDate } = params;

    const xmlRequest = `
      <Pull_ListPropertyAvailabilityCalendar_RQ>
        <Authentication>
          <UserName>${username}</UserName>
          <Password>${password}</Password>
        </Authentication>
        <PropertyID>${propertyId}</PropertyID>
        <DateFrom>${startDate}</DateFrom>
        <DateTo>${endDate}</DateTo>
      </Pull_ListPropertyAvailabilityCalendar_RQ>
    `;

    try {
      const xmlResponse = await firstValueFrom(
        this.httpService.post(
          'https://rm.rentalsunited.com/api/Handler.ashx',
          xmlRequest,
          {
            headers: { 'Content-Type': 'application/xml' },
          },
        ),
      );

      const jsonResponse = await parseStringPromise(xmlResponse?.data, {
        explicitArray: false,
      });

      return jsonResponse.Pull_ListPropertyAvailabilityCalendar_RS;
    } catch (error) {
      throw new BadRequestException(
        'Failed to retrieve availability data from Rentals United.',
      );
    }
  }

  /**
   * Retrieves min stay information from Rentals United API
   * @param params An object containing the required parameters:
   *   - username: Rentals United username
   *   - password: Rentals United password
   *   - propertyId: The ID of the property
   *   - startDate: The start date in YYYY-MM-DD format
   *   - endDate: The end date in YYYY-MM-DD format
   * @returns Parsed XML response as JSON
   */
  async getRentalsUnitedMinStay(params: {
    username: string;
    password: string;
    propertyId: string;
    startDate: string;
    endDate: string;
  }): Promise<any> {
    const { username, password, propertyId, startDate, endDate } = params;

    const xmlRequest = `
      <Pull_ListPropertyMinStay_RQ>
        <Authentication>
          <UserName>${username}</UserName>
          <Password>${password}</Password>
        </Authentication>
        <PropertyID>${propertyId}</PropertyID>
        <DateFrom>${startDate}</DateFrom>
        <DateTo>${endDate}</DateTo>
      </Pull_ListPropertyMinStay_RQ>
    `;

    try {
      const xmlResponse = await firstValueFrom(
        this.httpService.post(
          'https://rm.rentalsunited.com/api/Handler.ashx',
          xmlRequest,
          {
            headers: { 'Content-Type': 'application/xml' },
          },
        ),
      );
      const jsonResponse = await parseStringPromise(xmlResponse?.data, {
        explicitArray: false,
      });
      return jsonResponse.Pull_ListPropertyMinStay_RS;
    } catch (error) {
      throw new BadRequestException(
        'Failed to retrieve min stay data from Rentals United.',
      );
    }
  }

  /**
   * Retrieves pricing information from Rentals United API
   * @param params An object containing the required parameters:
   *   - username: Rentals United username
   *   - password: Rentals United password
   *   - propertyId: The ID of the property
   *   - startDate: The start date in YYYY-MM-DD format
   *   - endDate: The end date in YYYY-MM-DD format
   * @returns Parsed XML response as JSON
   */
  async getRentalsUnitedPricing(params: {
    username: string;
    password: string;
    propertyId: string;
    startDate: string;
    endDate: string;
  }): Promise<any> {
    const { username, password, propertyId, startDate, endDate } = params;

    const xmlRequest = `
      <Pull_ListPropertyPrices_RQ>
        <Authentication>
          <UserName>${username}</UserName>
          <Password>${password}</Password>
        </Authentication>
        <PropertyID>${propertyId}</PropertyID>
        <DateFrom>${startDate}</DateFrom>
        <DateTo>${endDate}</DateTo>
        <PricingModelMode>0</PricingModelMode>
      </Pull_ListPropertyPrices_RQ>
    `;

    try {
      const xmlResponse = await firstValueFrom(
        this.httpService.post(
          'https://rm.rentalsunited.com/api/Handler.ashx',
          xmlRequest,
          {
            headers: { 'Content-Type': 'application/xml' },
          },
        ),
      );
      const jsonResponse = await parseStringPromise(xmlResponse?.data, {
        explicitArray: false,
      });
      return jsonResponse.Pull_ListPropertyPrices_RS;
    } catch (error) {
      throw new BadRequestException(
        'Failed to retrieve pricing data from Rentals United.',
      );
    }
  }

  /**
   * Check availability for a specific property and date range
   * Returns detailed availability info including min stay, available units, and pricing
   * Excludes blocked dates (where availableUnits = 0)
   */
  async checkPropertyAvailability(
    propertyId: string,
    dateFrom: string,
    dateTo: string,
  ): Promise<{
    success: boolean;
    propertyId: string;
    dateRange: { from: string; to: string };
    availability: Array<{
      date: string;
      isAvailable: boolean;
      minStay: number;
      availableUnits: number;
      price: number;
    }>;
    summary: {
      totalDays: number;
      availableDays: number;
      blockedDays: number;
    };
  }> {
    // Validate dates
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(dateFrom) || !dateRegex.test(dateTo)) {
      throw new BadRequestException(
        'Invalid date format. Please use YYYY-MM-DD format.',
      );
    }

    const fromDate = new Date(dateFrom);
    const toDate = new Date(dateTo);

    if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime())) {
      throw new BadRequestException('Invalid dates provided.');
    }

    if (fromDate > toDate) {
      throw new BadRequestException(
        'Start date must be before or equal to end date.',
      );
    }

    // Get Rentals United credentials
    const apiKey = await this.apiKeyModel
      .findOne({ name: ApiKeyNames.RentalsUnited })
      .exec();

    if (!apiKey) {
      throw new BadRequestException(
        'Rentals United API key not found. Please configure API credentials.',
      );
    }

    // Decrypt password
    const decryptedPassword = await this.guestyService.getDecryptedToken(
      ApiKeyNames.RentalsUnited,
      apiKey.rentalsUnitedPassword,
    );

    // Fetch availability and pricing in parallel
    const [availabilityResponse, pricingResponse] = await Promise.all([
      this.getRentalsUnitedAvailability({
        username: apiKey.rentalsUnitedUsername,
        password: decryptedPassword,
        propertyId,
        startDate: dateFrom,
        endDate: dateTo,
      }),
      this.getRentalsUnitedPricing({
        username: apiKey.rentalsUnitedUsername,
        password: decryptedPassword,
        propertyId,
        startDate: dateFrom,
        endDate: dateTo,
      }),
    ]);

    // Parse availability data
    const calDays = availabilityResponse?.PropertyCalendar?.CalDay || [];
    const calDaysArray = Array.isArray(calDays) ? calDays : [calDays];

    const availability: Array<{
      date: string;
      isAvailable: boolean;
      minStay: number;
      availableUnits: number;
      price: number;
    }> = [];

    let availableDays = 0;
    let blockedDays = 0;

    calDaysArray.forEach((day: any) => {
      const date = day.$.Date;
      const minStay = parseInt(day.MinStay) || 1;
      const availableUnits = parseInt(day.$.Units) || 0;
      const price = this.findPriceForDate(date, pricingResponse) || 0;
      const isAvailable = availableUnits > 0;

      // Only include non-blocked dates (where availableUnits > 0)
      if (isAvailable) {
        availability.push({
          date,
          isAvailable,
          minStay,
          availableUnits,
          price,
        });
        availableDays++;
      } else {
        blockedDays++;
      }
    });

    return {
      success: true,
      propertyId,
      dateRange: {
        from: dateFrom,
        to: dateTo,
      },
      availability,
      summary: {
        totalDays: calDaysArray.length,
        availableDays,
        blockedDays,
      },
    };
  }
}
