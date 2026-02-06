import * as moment from 'moment';
import { ReservationRaw } from 'src/zendesk-apartment-view/types';

export function calculateStatuses(
  resList: ReservationRaw[],
  pivotDate: string,
  currentHour: number,
  CHECKIN_HOUR: number,
  CHECKOUT_HOUR: number,
): string[] {
  const statuses: string[] = [];

  for (const res of resList) {
    const df = moment(res.date_from).format('YYYY-MM-DD');
    const dt = moment(res.date_to).format('YYYY-MM-DD');

    if (df === pivotDate) {
      statuses.push(
        currentHour < CHECKIN_HOUR
          ? 'Checking In (Before Checkin)'
          : 'Checking In (After Checkin)',
      );
    }

    if (dt === pivotDate) {
      statuses.push(
        currentHour < CHECKOUT_HOUR
          ? 'Checking Out (Before Checkout)'
          : 'Checking Out (After Checkout)',
      );
    }

    if (
      moment(pivotDate).isBetween(df, dt, 'day', '[]') &&
      df !== pivotDate &&
      dt !== pivotDate
    ) {
      statuses.push('Currently Occupied');
    }
  }

  return statuses.length > 0 ? [...new Set(statuses)] : ['Vacant'];
}
