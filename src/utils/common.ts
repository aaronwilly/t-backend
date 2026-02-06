import * as moment from 'moment';
import { HttpService } from '@nestjs/axios';
import { Model } from 'mongoose';
import { ApiKey } from '../apikey/schemas/apikey.schema';
import { firstValueFrom } from 'rxjs';
import { GuestyService } from 'src/pms/connectorServices/guesty.service';

interface AvailabilityResponse {
  weekday: {
    startDate: Date;
    endDate: Date;
    price: number;
  } | null;
  weekend: {
    startDate: Date;
    endDate: Date;
    price: number;
  } | null;
}

interface GuestyCalendarDay {
  date: string;
  status: string;
  minNights: number;
  price: number;
  allotment?: number;
  isBasePrice?: boolean;
  reservationId?: string;
}

// Create a singleton instance of HttpService
const httpService = new HttpService();

export async function fetchListingAvailability<T extends { apiKey: any }>(
  listingId: string,
  searchMonths: number = 3,
  listingModel: Model<T>,
): Promise<
  Map<
    string,
    {
      available: boolean;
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

  try {
    // Fetch listing with apiKey details
    const listing = await listingModel
      .findOne({ externalListingId: listingId })
      .populate('apiKey')
      .exec();

    if (!listing)
      throw new Error(`No listing found with externalListingId: ${listingId}`);

    const apiKey = listing.apiKey as ApiKey;
    if (!apiKey?.guestyApiToken)
      throw new Error('No Guesty API token found for this listing');

    const decryptedToken = GuestyService.decryptToken(apiKey.guestyApiToken);

    const response = await firstValueFrom(
      httpService.get(
        `https://open-api.guesty.com/v1/availability-pricing/api/calendar/listings/${listingId}`,
        {
          params: {
            startDate,
            endDate,
            includeAllotment: true,
          },
          headers: {
            Authorization: `Bearer ${decryptedToken}`,
            Accept: 'application/json',
          },
        },
      ),
    );

    const calendar: GuestyCalendarDay[] = response.data.data.days;

    // Convert calendar array to availability map for easier processing
    const availabilityMap = new Map<
      string,
      {
        available: boolean;
        minNights: number;
        price: number;
        allotment?: number;
        isBasePrice?: boolean;
        reservationId?: string;
      }
    >();
    calendar.forEach((day) => {
      availabilityMap.set(day.date, {
        available: day.status === 'available',
        minNights: day.minNights || null,
        price: day.price || null,
        allotment: day.allotment || null,
        isBasePrice: day.isBasePrice || null,
        reservationId: day.reservationId || null,
      });
    });

    return availabilityMap;
  } catch (error) {
    // console.error('Error fetching Guesty calendar:', error);
    return new Map();
    // throw error;
  }
}

export async function listingAvailability<T extends { apiKey: any }>(
  listingId: string,
  searchMonths: number = 3,
  listingModel: Model<T>,
): Promise<AvailabilityResponse> {
  try {
    const availabilityMap = await fetchListingAvailability(
      listingId,
      searchMonths,
      listingModel,
    );
    return {
      weekday: findNextWeekdayAvailability(availabilityMap),
      weekend: findNextWeekendAvailability(availabilityMap),
    };
  } catch (error) {
    // console.error('Error fetching Guesty calendar:', error);
    // throw error;
    return {
      weekday: null,
      weekend: null,
    };
  }
}

function findNextWeekdayAvailability(
  availabilityMap: Map<
    string,
    { available: boolean; minNights: number; price: number }
  >,
): { startDate: Date; endDate: Date; price: number } | null {
  const dates = Array.from(availabilityMap.keys()).sort();

  for (let i = 0; i < dates.length - 3; i++) {
    const currentDate = moment(dates[i]);
    const dayOfWeek = currentDate.day();

    // Check if it's Monday or Tuesday (1 or 2)
    if (dayOfWeek === 1 || dayOfWeek === 2) {
      const startDate = currentDate.format('YYYY-MM-DD');
      const dayInfo = availabilityMap.get(startDate);

      if (!dayInfo) continue;

      // Get required number of nights
      const requiredNights = Math.max(3, dayInfo.minNights);

      // Check if we have enough days left in our date range
      if (i + requiredNights > dates.length) continue;

      // Check availability and collect prices for all required nights
      let allNightsAvailable = true;
      let totalPrice = 0;
      const nightsInfo = [];

      for (let night = 0; night < requiredNights; night++) {
        const nightDate = currentDate
          .clone()
          .add(night, 'days')
          .format('YYYY-MM-DD');
        const nightInfo = availabilityMap.get(nightDate);

        if (!nightInfo?.available) {
          allNightsAvailable = false;
          break;
        }

        nightsInfo.push(nightInfo);
        totalPrice += nightInfo.price;
      }

      if (allNightsAvailable) {
        return {
          startDate: new Date(startDate),
          endDate: new Date(
            currentDate
              .clone()
              .add(requiredNights, 'days')
              .format('YYYY-MM-DD'),
          ),
          price: totalPrice,
        };
      }
    }
  }

  return null;
}

function findNextWeekendAvailability(
  availabilityMap: Map<
    string,
    { available: boolean; minNights: number; price: number }
  >,
): { startDate: Date; endDate: Date; price: number } | null {
  const dates = Array.from(availabilityMap.keys()).sort();

  for (let i = 0; i < dates.length - 2; i++) {
    const currentDate = moment(dates[i]);

    // Check if it's Friday - friday => 5
    if (currentDate.day() === 5) {
      const fridayDate = currentDate.format('YYYY-MM-DD');
      const fridayInfo = availabilityMap.get(fridayDate);

      if (!fridayInfo) continue;

      // Get required number of nights - minimum 2 for weekend
      const requiredNights = Math.max(2, fridayInfo.minNights);

      // Check if we have enough days left in our date range
      if (i + requiredNights > dates.length) continue;

      // Check availability and collect prices for all required nights
      let allNightsAvailable = true;
      let totalPrice = 0;
      const nightsInfo = [];

      for (let night = 0; night < requiredNights; night++) {
        const nightDate = currentDate
          .clone()
          .add(night, 'days')
          .format('YYYY-MM-DD');
        const nightInfo = availabilityMap.get(nightDate);

        if (!nightInfo?.available) {
          allNightsAvailable = false;
          break;
        }

        nightsInfo.push(nightInfo);
        totalPrice += nightInfo.price;
      }

      if (allNightsAvailable) {
        return {
          startDate: new Date(fridayDate),
          endDate: new Date(
            currentDate
              .clone()
              .add(requiredNights, 'days')
              .format('YYYY-MM-DD'),
          ),
          price: totalPrice,
        };
      }
    }
  }

  return null;
}
