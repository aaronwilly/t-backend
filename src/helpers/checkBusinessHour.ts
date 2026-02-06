import * as moment from 'moment-timezone';
import { ListingDocument } from 'src/pms/schemas/listing.schema';

/**
 * Determines if a given date/time falls within business hours
 * @param businessHours - Business hours configuration from listing
 * @returns true if within business hours, false otherwise
 */
function isWithinBusinessHours(
  businessHours: {
    startHour?: number;
    startMinute?: number;
    endHour?: number;
    endMinute?: number;
    daysOfWeek?: number[];
  }, // Removed timezone parameter
): boolean {
  const {
    startHour = 8,
    startMinute = 30,
    endHour = 17,
    endMinute = 30,
    daysOfWeek = [1, 2, 3, 4, 5], // Monday-Friday
  } = businessHours;

  // ALWAYS use America/New_York timezone
  const timezone = 'America/New_York';
  const dateInTimezone = moment().tz(timezone);

  // Check if it's a business day
  const dayOfWeek = dateInTimezone.day();
  if (!daysOfWeek.includes(dayOfWeek)) {
    return false;
  }

  // Calculate time values in minutes
  const currentMinutes = dateInTimezone.hours() * 60 + dateInTimezone.minutes();
  const businessStartMinutes = startHour * 60 + startMinute;
  const businessEndMinutes = endHour * 60 + endMinute;

  return (
    currentMinutes >= businessStartMinutes &&
    currentMinutes <= businessEndMinutes
  );
}

/**
 * Gets the appropriate minStay value based on calendar date and business hours
 * @param calendarEntry - Calendar entry with date and minStay values
 * @param listing - Listing with business hours configuration
 * @returns The appropriate minStay value
 */
function getApplicableMinStay(
  calendarEntry: {
    date: Date;
    minStay?: number;
    minStayBusinessHour?: number;
  },
  listing: ListingDocument,
): number {
  // Default minStay is 1 if not specified
  const defaultMinStay = calendarEntry.minStay || 1;

  // If no business hours config or no business hours minStay is set, use default
  if (!listing.businessHoursMinStay || !(listing.isDynamicMinStayEnable > 0)) {
    return defaultMinStay;
  }

  // Check if the calendar date falls within business hours
  if (isWithinBusinessHours(listing.businessHoursMinStay)) {
    // Use business hours minStay if available in calendar, otherwise use listing's business hours minStay
    return listing.isDynamicMinStayEnable;
  }

  // Outside business hours, use regular minStay
  return defaultMinStay;
}

// Export the functions
export { isWithinBusinessHours, getApplicableMinStay };
