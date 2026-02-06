import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { FriendsFamilyService } from './friends-family.service';
import { FriendsFamilyReservationFilters } from './dto/friends-family-reservation.dto';

describe('FriendsFamilyService', () => {
  let service: FriendsFamilyService;

  const mockDataSource = {
    query: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FriendsFamilyService,
        {
          provide: getDataSourceToken(),
          useValue: mockDataSource,
        },
      ],
    }).compile();

    service = module.get<FriendsFamilyService>(FriendsFamilyService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getFriendsFamilyReservations', () => {
    it('should return reservations with default filters', async () => {
      const mockData = [
        {
          reservation_id: 'FF-1001',
          guestName: 'John Smith',
          listingName: 'Luxury Downtown Apartment',
          checkInDate: '2023-05-15T00:00:00.000Z',
          checkOutDate: '2023-05-20T00:00:00.000Z',
          los: 5,
          sentFriendsFamilyAmount: '0.00',
          feedbackSubmissionDate: null,
          userId: 'user-001',
          isFriendsFamily: 1,
          createdAt: '2023-04-10T00:00:00.000Z',
          updatedAt: '2023-04-10T00:00:00.000Z',
        },
      ];
      const mockCount = [{ total: 1 }];

      mockDataSource.query
        .mockResolvedValueOnce(mockData) // First call for data
        .mockResolvedValueOnce(mockCount); // Second call for count

      const filters: FriendsFamilyReservationFilters = {};
      const result = await service.getFriendsFamilyReservations(filters);

      expect(result.data).toBeDefined();
      expect(result.total).toBe(1);
      expect(result.page).toBe(1);
      expect(result.limit).toBe(10);
      expect(result.data.length).toBe(1);
      expect(result.data[0].sentFriendsFamilyAmount).toBe(0);
      expect(result.data[0].isFriendsFamily).toBe(true);
    });

    it('should filter by sentFriendsFamilyAmount', async () => {
      const mockData = [
        {
          reservation_id: 'FF-1002',
          guestName: 'Emily Johnson',
          listingName: 'Beachfront Villa',
          checkInDate: '2023-06-01T00:00:00.000Z',
          checkOutDate: '2023-06-07T00:00:00.000Z',
          los: 6,
          sentFriendsFamilyAmount: '150.00',
          feedbackSubmissionDate: '2023-06-10T00:00:00.000Z',
          userId: 'user-002',
          isFriendsFamily: 1,
          createdAt: '2023-05-15T00:00:00.000Z',
          updatedAt: '2023-06-10T00:00:00.000Z',
        },
      ];
      const mockCount = [{ total: 1 }];

      mockDataSource.query
        .mockResolvedValueOnce(mockData)
        .mockResolvedValueOnce(mockCount);

      const filters: FriendsFamilyReservationFilters = {
        sentFriendsFamilyAmount: 150.0,
      };
      const result = await service.getFriendsFamilyReservations(filters);

      expect(result.data[0].sentFriendsFamilyAmount).toBe(150.0);
    });

    it('should filter by hasFeedback = true', async () => {
      const mockData = [
        {
          reservation_id: 'FF-1002',
          guestName: 'Emily Johnson',
          listingName: 'Beachfront Villa',
          checkInDate: '2023-06-01T00:00:00.000Z',
          checkOutDate: '2023-06-07T00:00:00.000Z',
          los: 6,
          sentFriendsFamilyAmount: '150.00',
          feedbackSubmissionDate: '2023-06-10T00:00:00.000Z',
          userId: 'user-002',
          isFriendsFamily: 1,
          createdAt: '2023-05-15T00:00:00.000Z',
          updatedAt: '2023-06-10T00:00:00.000Z',
        },
      ];
      const mockCount = [{ total: 1 }];

      mockDataSource.query
        .mockResolvedValueOnce(mockData)
        .mockResolvedValueOnce(mockCount);

      const filters: FriendsFamilyReservationFilters = {
        hasFeedback: true,
        sentFriendsFamilyAmount: 150.0,
      };
      const result = await service.getFriendsFamilyReservations(filters);

      expect(mockDataSource.query).toHaveBeenCalledWith(
        expect.stringContaining('f.submission_date IS NOT NULL'),
        expect.any(Array),
      );
      expect(result.data[0].feedbackSubmissionDate).not.toBeNull();
    });

    it('should filter by hasFeedback = false', async () => {
      const mockData = [
        {
          reservation_id: 'FF-1003',
          guestName: 'John Doe',
          listingName: 'City Apartment',
          checkInDate: '2023-07-01T00:00:00.000Z',
          checkOutDate: '2023-07-05T00:00:00.000Z',
          los: 4,
          sentFriendsFamilyAmount: '0.00',
          feedbackSubmissionDate: null,
          userId: 'user-003',
          isFriendsFamily: 1,
          createdAt: '2023-06-15T00:00:00.000Z',
          updatedAt: '2023-06-15T00:00:00.000Z',
        },
      ];
      const mockCount = [{ total: 1 }];

      mockDataSource.query
        .mockResolvedValueOnce(mockData)
        .mockResolvedValueOnce(mockCount);

      const filters: FriendsFamilyReservationFilters = {
        hasFeedback: false,
      };
      const result = await service.getFriendsFamilyReservations(filters);

      expect(mockDataSource.query).toHaveBeenCalledWith(
        expect.stringContaining('f.submission_date IS NULL'),
        expect.any(Array),
      );
      expect(result.data[0].feedbackSubmissionDate).toBeNull();
    });

    it('should show all reservations when hasFeedback is undefined', async () => {
      const mockData = [
        {
          reservation_id: 'FF-1004',
          guestName: 'Jane Smith',
          listingName: 'Mountain Cabin',
          checkInDate: '2023-08-01T00:00:00.000Z',
          checkOutDate: '2023-08-05T00:00:00.000Z',
          los: 4,
          sentFriendsFamilyAmount: '75.00',
          feedbackSubmissionDate: '2023-08-10T00:00:00.000Z',
          userId: 'user-004',
          isFriendsFamily: 1,
          createdAt: '2023-07-15T00:00:00.000Z',
          updatedAt: '2023-08-10T00:00:00.000Z',
        },
        {
          reservation_id: 'FF-1005',
          guestName: 'Bob Wilson',
          listingName: 'Lake House',
          checkInDate: '2023-08-10T00:00:00.000Z',
          checkOutDate: '2023-08-15T00:00:00.000Z',
          los: 5,
          sentFriendsFamilyAmount: '0.00',
          feedbackSubmissionDate: null,
          userId: 'user-005',
          isFriendsFamily: 1,
          createdAt: '2023-07-20T00:00:00.000Z',
          updatedAt: '2023-07-20T00:00:00.000Z',
        },
      ];
      const mockCount = [{ total: 2 }];

      mockDataSource.query
        .mockResolvedValueOnce(mockData)
        .mockResolvedValueOnce(mockCount);

      const filters: FriendsFamilyReservationFilters = {
        // hasFeedback is undefined, should show all
      };
      const result = await service.getFriendsFamilyReservations(filters);

      expect(mockDataSource.query).toHaveBeenCalledWith(
        expect.not.stringContaining('f.submission_date'),
        expect.any(Array),
      );
      expect(result.data).toHaveLength(2);
      expect(result.total).toBe(2);
    });
    it('should filter by sentFriendsFamilyAmount = 0', async () => {
      const mockData = [
        {
          reservation_id: 'res1',
          guestName: 'John Doe',
          listingName: 'Test Listing',
          checkInDate: '2023-01-01',
          checkOutDate: '2023-01-05',
          los: 4,
          sentFriendsFamilyAmount: '0.00',
          feedbackSubmissionDate: null,
          userId: 'user1',
          isFriendsFamily: 1,
          createdAt: '2023-01-01T00:00:00Z',
          updatedAt: '2023-01-01T00:00:00Z',
        },
      ];
      const mockCount = [{ total: 1 }];

      mockDataSource.query
        .mockResolvedValueOnce(mockData)
        .mockResolvedValueOnce(mockCount);

      const result = await service.getFriendsFamilyReservations({
        sentFriendsFamilyAmount: 0,
      });

      expect(mockDataSource.query).toHaveBeenCalledWith(
        expect.stringContaining('r.sent_friends_family_amount = ?'),
        expect.arrayContaining([expect.any(String), expect.any(String), '0']),
      );
      expect(result.data).toHaveLength(1);
      expect(result.data[0].sentFriendsFamilyAmount).toBe(0);
      expect(result.total).toBe(1);
    });

    it('should filter by sentFriendsFamilyAmount = -1 (non-zero amounts)', async () => {
      const mockData = [
        {
          reservation_id: 'res1',
          guestName: 'John Doe',
          listingName: 'Test Listing',
          checkInDate: '2023-01-01',
          checkOutDate: '2023-01-05',
          los: 4,
          sentFriendsFamilyAmount: '100.00',
          feedbackSubmissionDate: null,
          userId: 'user1',
          isFriendsFamily: 1,
          createdAt: '2023-01-01T00:00:00Z',
          updatedAt: '2023-01-01T00:00:00Z',
        },
      ];
      const mockCount = [{ total: 1 }];

      mockDataSource.query
        .mockResolvedValueOnce(mockData)
        .mockResolvedValueOnce(mockCount);

      const result = await service.getFriendsFamilyReservations({
        sentFriendsFamilyAmount: -1,
      });

      expect(mockDataSource.query).toHaveBeenCalledWith(
        expect.stringContaining('r.sent_friends_family_amount != 0'),
        expect.arrayContaining([expect.any(String), expect.any(String)]),
      );
      expect(result.data).toHaveLength(1);
      expect(result.data[0].sentFriendsFamilyAmount).toBe(100);
      expect(result.total).toBe(1);
    });

    it('should filter by search term across guest name, listing name, and reservation ID', async () => {
      const mockData = [
        {
          reservation_id: 'res123',
          guestName: 'John Doe',
          listingName: 'Beach House',
          checkInDate: '2023-01-01',
          checkOutDate: '2023-01-05',
          los: 4,
          sentFriendsFamilyAmount: '100.00',
          feedbackSubmissionDate: null,
          userId: 'user1',
          isFriendsFamily: 1,
          createdAt: '2023-01-01T00:00:00Z',
          updatedAt: '2023-01-01T00:00:00Z',
        },
      ];
      const mockCount = [{ total: 1 }];

      mockDataSource.query
        .mockResolvedValueOnce(mockData)
        .mockResolvedValueOnce(mockCount);

      const result = await service.getFriendsFamilyReservations({
        search: 'John',
      });

      expect(mockDataSource.query).toHaveBeenCalledWith(
        expect.stringContaining(
          '(CONCAT(r.name, " ", r.sur_name) LIKE ? OR ma.listing_name LIKE ? OR r.reservation_id LIKE ?)',
        ),
        expect.arrayContaining([
          expect.any(String),
          expect.any(String),
          '%John%',
          '%John%',
          '%John%',
        ]),
      );
      expect(result.data).toHaveLength(1);
      expect(result.total).toBe(1);
    });

    it('should handle pagination', async () => {
      const mockData = [
        {
          reservation_id: 'FF-1001',
          guestName: 'John Smith',
          listingName: 'Luxury Downtown Apartment',
          checkInDate: '2023-05-15T00:00:00.000Z',
          checkOutDate: '2023-05-20T00:00:00.000Z',
          los: 5,
          sentFriendsFamilyAmount: '0.00',
          feedbackSubmissionDate: null,
          userId: 'user-001',
          isFriendsFamily: 1,
          createdAt: '2023-04-10T00:00:00.000Z',
          updatedAt: '2023-04-10T00:00:00.000Z',
        },
      ];
      const mockCount = [{ total: 5 }];

      mockDataSource.query
        .mockResolvedValueOnce(mockData)
        .mockResolvedValueOnce(mockCount);

      const filters: FriendsFamilyReservationFilters = {
        page: 1,
        limit: 2,
      };
      const result = await service.getFriendsFamilyReservations(filters);

      expect(result.page).toBe(1);
      expect(result.limit).toBe(2);
      expect(result.total).toBe(5);
    });
  });

  describe('updateFriendsFamilyAmount', () => {
    it('should update the sent friends family amount successfully', async () => {
      const mockReservation = {
        reservation_id: 'FF-1001',
        guestName: 'John Smith',
        listingName: 'Luxury Downtown Apartment',
        checkInDate: '2023-05-15T00:00:00.000Z',
        checkOutDate: '2023-05-20T00:00:00.000Z',
        los: 5,
        sentFriendsFamilyAmount: '0.00',
        feedbackSubmissionDate: null,
        userId: 'user-001',
        isFriendsFamily: 1,
        createdAt: '2023-04-10T00:00:00.000Z',
        updatedAt: '2023-04-10T00:00:00.000Z',
      };

      mockDataSource.query
        .mockResolvedValueOnce([mockReservation]) // Check query
        .mockResolvedValueOnce(undefined) // Update query
        .mockResolvedValueOnce([mockReservation]); // Fetch updated reservation

      const updateDto = {
        reservationId: 'FF-1001',
        amount: 100.0,
      };

      const result = await service.updateFriendsFamilyAmount(updateDto);

      expect(result.reservationId).toBe('FF-1001');
      expect(result.sentFriendsFamilyAmount).toBe(100.0);
      expect(result.updatedAt).toBeDefined();
    });

    it('should throw error for non-existent reservation', async () => {
      mockDataSource.query.mockResolvedValueOnce([]); // Empty result for check query

      const updateDto = {
        reservationId: 'NON-EXISTENT',
        amount: 100.0,
      };

      await expect(
        service.updateFriendsFamilyAmount(updateDto),
      ).rejects.toThrow(
        'Friends/Family reservation with ID NON-EXISTENT not found',
      );
    });

    it('should update the updatedAt timestamp', async () => {
      const mockReservation = {
        reservation_id: 'FF-1001',
        guestName: 'John Smith',
        listingName: 'Luxury Downtown Apartment',
        checkInDate: '2023-05-15T00:00:00.000Z',
        checkOutDate: '2023-05-20T00:00:00.000Z',
        los: 5,
        sentFriendsFamilyAmount: '200.00',
        feedbackSubmissionDate: null,
        userId: 'user-001',
        isFriendsFamily: 1,
        createdAt: '2023-04-10T00:00:00.000Z',
        updatedAt: '2023-04-10T00:00:00.000Z',
      };

      mockDataSource.query
        .mockResolvedValueOnce([mockReservation]) // Check query
        .mockResolvedValueOnce(undefined) // Update query
        .mockResolvedValueOnce([mockReservation]); // Fetch updated reservation

      const updateDto = {
        reservationId: 'FF-1001',
        amount: 200.0,
      };

      const beforeUpdate = new Date();
      const result = await service.updateFriendsFamilyAmount(updateDto);
      const afterUpdate = new Date();

      const updatedAtDate = new Date(result.updatedAt);
      expect(updatedAtDate.getTime()).toBeGreaterThanOrEqual(
        beforeUpdate.getTime(),
      );
      expect(updatedAtDate.getTime()).toBeLessThanOrEqual(
        afterUpdate.getTime(),
      );
    });
  });
});
