import * as moment from 'moment';

function getNearestRes(reservations, created_at: Date) {
  // Get today's date
  const today = moment(created_at).startOf('day');
  // Filter out reservations that are cancelled if there is another one that is not cancelled
  const notCancelledReservations = reservations.filter(
    (r) => r.cancel_type_id === 'NA',
  );
  let reservationsToCheck =
    notCancelledReservations.length > 0
      ? notCancelledReservations
      : reservations;
  // Filter out reservations that are in the past if there is another one that is current or future
  const futureReservations = reservationsToCheck.filter((r) =>
    moment(r.date_to).isSameOrAfter(today),
  );
  reservationsToCheck =
    futureReservations.length > 0 ? futureReservations : reservationsToCheck;
  // Find the reservation that is closest to today
  const closestReservation = reservationsToCheck.reduce(
    (closest, r) => {
      const dateFrom = moment(r.date_from);
      const diffDays = Math.abs(dateFrom.diff(today, 'days'));
      return diffDays < closest.diffDays
        ? { reservation: r, diffDays }
        : closest;
    },
    { reservation: null, diffDays: Infinity },
  ).reservation;
  return closestReservation;
}

export { getNearestRes };
