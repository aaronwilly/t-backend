// Add this to your calendar service

interface CalendarComparison {
  date: string;
  matches: boolean;
  differences: {
    field: string;
    dbValue: any;
    ruValue: any;
  }[];
  dbData: {
    isBlocked: boolean;
    minStay?: number;
    totalCapacity?: number;
    totalAvailable?: number;
    reservationCount: number;
    calendarMinStay?: number;
  };
  ruData: {
    isAvailable: boolean;
    unitsAvailable: number;
    reservations: number;
    minimumStay?: number;
  };
}

interface VerificationResult {
  listing: {
    externalListingId: string;
    pms: string;
  };
  dateRange: {
    from: string;
    to: string;
  };
  summary: {
    totalDays: number;
    matchingDays: number;
    mismatchedDays: number;
    matchPercentage: number;
  };
  mismatches: CalendarComparison[];
  allComparisons: CalendarComparison[];
  comment?: string;
}

export { CalendarComparison, VerificationResult };
