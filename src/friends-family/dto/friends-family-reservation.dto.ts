export interface FriendsFamilyReservationFilters {
  checkOutDateFrom?: string;
  checkOutDateTo?: string;
  sentFriendsFamilyAmount?: number;
  hasFeedback?: boolean;
  search?: string;
  showOnly?: string;
  page?: number;
  limit?: number;
}

export class FriendsFamilyReservation {
  reservationId: string;
  guestName: string;
  listingName: string;
  checkInDate: string;
  checkOutDate: string;
  los: number;
  reservationStatus: string;
  sentFriendsFamilyAmount: number;
  feedbackSubmissionDate: string | null;
  userId: string;
  isFriendsFamily: boolean;
  createdAt: string;
  updatedAt: string;
}

export class UpdateFriendsFamilyAmountDto {
  reservationId: string;
  amount: number;
}
