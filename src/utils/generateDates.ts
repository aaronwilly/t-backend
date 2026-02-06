function generateDates(startDate: string, endDate?: string) {
  const start = new Date(startDate);
  const end = new Date(endDate ? endDate : generateTwoYearsFromNow());
  const dates: string[] = [];

  while (start <= end) {
    dates.push(start.toISOString().split('T')[0]);
    start.setDate(start.getDate() + 1);
  }

  return dates;
}
function generateTwoYearsFromNow(): string {
  const today = new Date();
  today.setFullYear(today.getFullYear() + 2);
  return today.toISOString().split('T')[0];
}

function subtractYearsFromDate(dateStr: string, years: number): string {
  const date = new Date(dateStr);
  date.setFullYear(date.getFullYear() - years);
  return date.toISOString().split('T')[0];
}

function subtractDaysFromDate(dateStr: string, days: number): string {
  const date = new Date(dateStr);
  date.setDate(date.getDate() - days);
  return date.toISOString().split('T')[0];
}

// Generate an array of dates between start and end (inclusive)
function generateDateRange(start: Date, end: Date): string[] {
  const dateRange: string[] = [];
  const currentDate = new Date(start);

  while (currentDate <= end) {
    dateRange.push(currentDate.toISOString().split('T')[0]); // Format as 'YYYY-MM-DD'
    currentDate.setDate(currentDate.getDate() + 1); // Move to the next day
  }

  return dateRange;
}
function formatDateToYYYYMMDD(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0'); // Months are 0-indexed
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function countDays(startDate: string, endDate: string): number {
  // Convert the ISO string dates to Date objects
  const start = new Date(startDate);
  const end = new Date(endDate);

  // Calculate the difference in milliseconds
  const timeDifference = end.getTime() - start.getTime();

  // Convert milliseconds to days (1 day = 24 * 60 * 60 * 1000 milliseconds)
  const daysDifference = Math.ceil(timeDifference / (1000 * 60 * 60 * 24));

  return daysDifference;
}

function getLastDayOfMonth(date: Date) {
  return new Date(Date.UTC(date.getFullYear(), date.getMonth() + 1, 0));
}

const parseAsUTC = (dateString: Date) => {
  const date = new Date(dateString);
  return new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()),
  );
};

function getFirstDayOfMonth(date: Date) {
  return new Date(Date.UTC(date.getFullYear(), date.getMonth(), 1));
}

export {
  generateDates,
  generateTwoYearsFromNow,
  subtractYearsFromDate,
  subtractDaysFromDate,
  generateDateRange,
  formatDateToYYYYMMDD,
  countDays,
  getLastDayOfMonth,
  parseAsUTC,
  getFirstDayOfMonth,
};
