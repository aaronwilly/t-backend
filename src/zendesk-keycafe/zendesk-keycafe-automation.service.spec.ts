const mockMoment = {
  tz: jest.fn().mockReturnThis(),
  format: jest.fn().mockReturnValue('2024-01-15'),
  hour: jest.fn().mockReturnValue(12),
  toISOString: jest.fn().mockReturnValue('2024-01-15T12:00:00.000Z'),
  add: jest.fn().mockReturnThis(),
  subtract: jest.fn().mockReturnThis(),
  isBefore: jest.fn().mockReturnValue(false),
};

const mockMomentFunction: any = jest.fn(() => mockMoment);
mockMomentFunction.tz = jest.fn(() => mockMoment);

jest.mock('moment-timezone', () => mockMomentFunction);

import { Test, TestingModule } from '@nestjs/testing';
import { HttpService } from '@nestjs/axios';
import { DataSource } from 'typeorm';
import { getModelToken } from '@nestjs/mongoose';
import { KeycafeAutomationService } from './zendesk-keycafe-automation.service';
import { KeyMapping } from '../zendesk-apartment-view/schema/internal_key_mapping.schema';
import { KeycafeEvent } from './schema/keycafe-event.schema';
import { KeycafeAlertLog } from './schema/keycafe-alerts.schema';

describe('KeycafeAutomationService', () => {
  let service: KeycafeAutomationService;
  let mockHttpService: jest.Mocked<HttpService>;
  let mockDataSource: jest.Mocked<DataSource>;
  let keycafeMappingModel: any;
  let keycafeEventModel: any;
  let keycafeAlertLogModel: any;

  beforeEach(async () => {
    const mockAxiosRef = {
      get: jest.fn().mockResolvedValue({ data: [] }),
      post: jest.fn().mockResolvedValue({ data: {} }),
    };

    mockHttpService = {
      axiosRef: mockAxiosRef,
    } as any;

    mockDataSource = {
      query: jest.fn(),
    } as any;

    keycafeMappingModel = {
      findOne: jest.fn(),
      find: jest.fn(),
    };

    keycafeEventModel = {
      create: jest.fn(),
      save: jest.fn(),
      find: jest.fn(),
      findOne: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue(null),
      }),
    };

    keycafeAlertLogModel = {
      create: jest.fn(),
      save: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        KeycafeAutomationService,
        {
          provide: HttpService,
          useValue: mockHttpService,
        },
        {
          provide: DataSource,
          useValue: mockDataSource,
        },
        {
          provide: getModelToken(KeyMapping.name, 'zendesk'),
          useValue: keycafeMappingModel,
        },
        {
          provide: getModelToken(KeycafeEvent.name, 'zendesk'),
          useValue: keycafeEventModel,
        },
        {
          provide: getModelToken(KeycafeAlertLog.name, 'zendesk'),
          useValue: keycafeAlertLogModel,
        },
      ],
    }).compile();

    service = module.get<KeycafeAutomationService>(KeycafeAutomationService);
  });

  describe('handleManualKeyAddition', () => {
    beforeEach(() => {
      mockDataSource.query.mockResolvedValue([]);
      jest
        .spyOn(service as any, 'markKeyAsDroppedOff')
        .mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'markKeyAsAwaitingGuest')
        .mockResolvedValue(undefined);
    });

    it('should mark checkout reservation as dropped off', async () => {
      const mockCheckoutRes = [
        { reservation_id: 'checkout-123', property_id: 'prop-1' },
      ];
      mockDataSource.query
        .mockResolvedValueOnce(mockCheckoutRes)
        .mockResolvedValueOnce([]);

      const markDroppedOffSpy = jest.spyOn(
        service as any,
        'markKeyAsDroppedOff',
      );

      await service.handleManualKeyAddition(123, 'prop-1');

      expect(markDroppedOffSpy).toHaveBeenCalledWith('checkout-123');
    });

    it('should mark checkin reservation as awaiting guest when after 11 AM', async () => {
      const mockCheckinRes = [
        { reservation_id: 'checkin-456', property_id: 'prop-1' },
      ];
      mockDataSource.query
        .mockResolvedValueOnce([]) // no checkout
        .mockResolvedValueOnce(mockCheckinRes); // checkin found

      // Mock current hour to be after 11 AM
      mockMoment.tz.mockReturnValue({
        format: jest.fn().mockReturnValue('2023-01-01'),
        hour: jest.fn().mockReturnValue(15), // 3 PM
      });

      // Mock wasKeyInBinAfter11AM to return true
      jest
        .spyOn(service as any, 'wasKeyInBinAfter11AM')
        .mockResolvedValue(true);
      const markAwaitingGuestSpy = jest.spyOn(
        service as any,
        'markKeyAsAwaitingGuest',
      );

      await service.handleManualKeyAddition(123, 'prop-1');

      expect(markAwaitingGuestSpy).toHaveBeenCalledWith('checkin-456');
    });

    it('should not mark checkin as awaiting guest when before 11 AM', async () => {
      const mockCheckinRes = [
        { reservation_id: 'checkin-456', property_id: 'prop-1' },
      ];
      mockDataSource.query
        .mockResolvedValueOnce([]) // no checkout
        .mockResolvedValueOnce(mockCheckinRes); // checkin found

      // Mock current hour to be before 11 AM
      mockMoment.tz.mockReturnValue({
        format: jest.fn().mockReturnValue('2023-01-01'),
        hour: jest.fn().mockReturnValue(9), // 9 AM
      });

      const markAwaitingGuestSpy = jest.spyOn(
        service as any,
        'markKeyAsAwaitingGuest',
      );

      await service.handleManualKeyAddition(123, 'prop-1');

      expect(markAwaitingGuestSpy).not.toHaveBeenCalled();
    });

    it('should handle both checkout and checkin reservations', async () => {
      const mockCheckoutRes = [
        { reservation_id: 'checkout-123', property_id: 'prop-1' },
      ];
      const mockCheckinRes = [
        { reservation_id: 'checkin-456', property_id: 'prop-1' },
      ];
      mockDataSource.query
        .mockResolvedValueOnce(mockCheckoutRes)
        .mockResolvedValueOnce(mockCheckinRes);

      // Mock current hour to be after 11 AM
      mockMoment.tz.mockReturnValue({
        format: jest.fn().mockReturnValue('2023-01-01'),
        hour: jest.fn().mockReturnValue(15), // 3 PM
      });

      // Mock wasKeyInBinAfter11AM to return true
      jest
        .spyOn(service as any, 'wasKeyInBinAfter11AM')
        .mockResolvedValue(true);
      const markDroppedOffSpy = jest.spyOn(
        service as any,
        'markKeyAsDroppedOff',
      );
      const markAwaitingGuestSpy = jest.spyOn(
        service as any,
        'markKeyAsAwaitingGuest',
      );

      await service.handleManualKeyAddition(123, 'prop-1');

      expect(markDroppedOffSpy).toHaveBeenCalledWith('checkout-123');
      expect(markAwaitingGuestSpy).toHaveBeenCalledWith('checkin-456');
    });
  });

  describe('Utility Methods', () => {
    describe('getInternalNameFromKeyId', () => {
      it('should return internal name for valid key ID', async () => {
        keycafeMappingModel.findOne.mockResolvedValue({
          internal_name: 'prop-123',
        });

        const result = await (service as any).getInternalNameFromKeyId(456);

        expect(result).toBe('prop-123');
        expect(keycafeMappingModel.findOne).toHaveBeenCalledWith({
          keycafe_key_id: '456',
        });
      });

      it('should return null when key ID not found', async () => {
        keycafeMappingModel.findOne.mockResolvedValue(null);

        const result = await (service as any).getInternalNameFromKeyId(999);

        expect(result).toBeNull();
      });
    });

    describe('getKeyCafeIdFromInternalName', () => {
      it('should return keycafe ID for valid internal name', async () => {
        keycafeMappingModel.findOne.mockResolvedValue({
          keycafe_key_id: '789',
        });

        const result = await (service as any).getKeyCafeIdFromInternalName(
          'prop-abc',
        );

        expect(result).toBe('789');
        expect(keycafeMappingModel.findOne).toHaveBeenCalledWith({
          internal_name: 'prop-abc',
        });
      });

      it('should return null when internal name not found', async () => {
        keycafeMappingModel.findOne.mockResolvedValue(null);

        const result = await (service as any).getKeyCafeIdFromInternalName(
          'invalid-prop',
        );

        expect(result).toBeNull();
      });
    });

    describe('findReservationByDate', () => {
      it('should find checkin reservation for given date', async () => {
        const mockReservation = {
          reservation_id: 'res-123',
          property_id: 'prop-1',
        };
        mockDataSource.query.mockResolvedValue([mockReservation]);

        const result = await (service as any).findReservationByDate(
          'prop-1',
          '2024-01-15',
          'checkin',
        );

        expect(result).toEqual(mockReservation);
        expect(mockDataSource.query).toHaveBeenCalledWith(
          expect.stringContaining('date_from = ?'),
          ['prop-1', '2024-01-15'],
        );
      });

      it('should find checkout reservation for given date', async () => {
        const mockReservation = {
          reservation_id: 'res-456',
          property_id: 'prop-2',
        };
        mockDataSource.query.mockResolvedValue([mockReservation]);

        const result = await (service as any).findReservationByDate(
          'prop-2',
          '2024-01-15',
          'checkout',
        );

        expect(result).toEqual(mockReservation);
        expect(mockDataSource.query).toHaveBeenCalledWith(
          expect.stringContaining('date_to = ?'),
          ['prop-2', '2024-01-15'],
        );
      });

      it('should return null when no reservation found', async () => {
        mockDataSource.query.mockResolvedValue([]);

        const result = await (service as any).findReservationByDate(
          'prop-1',
          '2024-01-15',
          'checkin',
        );

        expect(result).toBeNull();
      });
    });

    describe('convertCityToChannelName', () => {
      it('should convert hyphenated city names correctly', () => {
        const result = (service as any).convertCityToChannelName('new-york');
        expect(result).toBe('ny-ground-operations');
      });

      it('should convert single word city names correctly', () => {
        const result = (service as any).convertCityToChannelName('boston');
        expect(result).toBe('bo-ground-operations');
      });

      it('should handle empty city name', () => {
        const result = (service as any).convertCityToChannelName('');
        expect(result).toBe('critical-errors');
      });

      it('should handle null city name', () => {
        const result = (service as any).convertCityToChannelName(null);
        expect(result).toBe('critical-errors');
      });
    });
  });

  describe('handleKeycafeEvent', () => {
    const mockPickupEvent = {
      type: 'PICKUP',
      keyId: 123,
      dateCreated: new Date('2024-01-15T10:00:00Z'),
    } as any;

    beforeEach(() => {
      jest
        .spyOn(service as any, 'getInternalNameFromKeyId')
        .mockResolvedValue('prop-1');
      jest
        .spyOn(service as any, 'findReservationByDate')
        .mockResolvedValue(null);
      jest.spyOn(service as any, 'postSlackAlert').mockResolvedValue(undefined);
      mockDataSource.query.mockResolvedValue([{ city: 'new-york' }]);
    });

    describe('PICKUP events', () => {
      it('should handle pickup with today checkin reservation', async () => {
        jest
          .spyOn(service as any, 'findReservationByDate')
          .mockResolvedValueOnce({ reservation_id: 'res-today' })
          .mockResolvedValueOnce(null);

        mockDataSource.query
          .mockResolvedValueOnce([{ city: 'new-york' }]) // city query
          .mockResolvedValueOnce(undefined) // UPDATE reservations
          .mockResolvedValueOnce(undefined); // UPDATE perm_res

        await service.handleKeycafeEvent(mockPickupEvent);

        expect(mockDataSource.query).toHaveBeenCalledWith(
          'UPDATE reservations SET key_cafe_retrieved = 1 WHERE reservation_id = ?',
          ['res-today'],
        );
        expect(mockDataSource.query).toHaveBeenCalledWith(
          'UPDATE perm_res SET guest_arrived_summary = 1 WHERE reservation_id = ?',
          ['res-today'],
        );
      });

      it('should handle pickup with yesterday checkin reservation', async () => {
        jest
          .spyOn(service as any, 'findReservationByDate')
          .mockResolvedValueOnce(null) // today
          .mockResolvedValueOnce({ reservation_id: 'res-yesterday' }); // yesterday

        mockDataSource.query
          .mockResolvedValueOnce([{ city: 'new-york' }]) // city query
          .mockResolvedValueOnce(undefined) // UPDATE reservations
          .mockResolvedValueOnce(undefined); // UPDATE perm_res

        await service.handleKeycafeEvent(mockPickupEvent);

        expect(mockDataSource.query).toHaveBeenCalledWith(
          'UPDATE reservations SET key_cafe_retrieved = 1 WHERE reservation_id = ?',
          ['res-yesterday'],
        );
      });

      it('should send alert when no reservation found for pickup', async () => {
        jest
          .spyOn(service as any, 'findReservationByDate')
          .mockResolvedValueOnce(null) // today
          .mockResolvedValueOnce(null); // yesterday

        const postSlackAlertSpy = jest.spyOn(service as any, 'postSlackAlert');

        await service.handleKeycafeEvent(mockPickupEvent);

        expect(postSlackAlertSpy).toHaveBeenCalledWith(
          '⚠️ Key picked up for prop-1, but no check-in found for today or yesterday.',
          'ny-ground-operations',
        );
      });
    });

    describe('DROPOFF events', () => {
      const mockDropoffEvent = {
        type: 'DROPOFF',
        keyId: 123,
        dateCreated: new Date('2024-01-15T15:00:00Z'), // 3 PM
      } as any;

      it('should handle dropoff with today checkout reservation', async () => {
        jest
          .spyOn(service as any, 'findReservationByDate')
          .mockResolvedValueOnce({ reservation_id: 'res-checkout' }) // checkout
          .mockResolvedValueOnce(null); // checkin

        mockDataSource.query
          .mockResolvedValueOnce([{ city: 'new-york' }]) // city query
          .mockResolvedValueOnce(undefined); // UPDATE reservations

        await service.handleKeycafeEvent(mockDropoffEvent);

        expect(mockDataSource.query).toHaveBeenCalledWith(
          'UPDATE reservations SET key_cafe_dropped = 1 WHERE reservation_id = ?',
          ['res-checkout'],
        );
      });

      it('should mark checkin as awaiting guest when dropoff after 11 AM', async () => {
        const lateDropoffEvent = {
          ...mockDropoffEvent,
          dateCreated: new Date('2024-01-15T15:00:00Z'), // 3 PM
        };

        jest
          .spyOn(service as any, 'findReservationByDate')
          .mockResolvedValueOnce({ reservation_id: 'res-checkout' }) // checkout
          .mockResolvedValueOnce({ reservation_id: 'res-checkin' }); // checkin

        const markKeyAsAwaitingGuestSpy = jest
          .spyOn(service as any, 'markKeyAsAwaitingGuest')
          .mockResolvedValue(undefined);

        mockDataSource.query
          .mockResolvedValueOnce([{ city: 'new-york' }]) // city query
          .mockResolvedValueOnce(undefined) // UPDATE reservations for checkout
          .mockResolvedValueOnce(undefined); // UPDATE reservations for checkin awaiting guest

        await service.handleKeycafeEvent(lateDropoffEvent);

        expect(markKeyAsAwaitingGuestSpy).toHaveBeenCalledWith('res-checkin');
      });

      it('should handle manual key addition when no checkout found', async () => {
        jest
          .spyOn(service as any, 'findReservationByDate')
          .mockResolvedValue(null);
        const handleManualKeyAdditionSpy = jest
          .spyOn(service as any, 'handleManualKeyAddition')
          .mockResolvedValue(undefined);
        const postSlackAlertSpy = jest.spyOn(service as any, 'postSlackAlert');

        // Mock getUnitOccupancyContext to return vacant status
        jest
          .spyOn(service as any, 'getUnitOccupancyContext')
          .mockResolvedValue({
            isOccupied: false,
            category: 'vacant',
            lastCheckoutDate: 'Unknown',
          });

        await service.handleKeycafeEvent(mockDropoffEvent);

        expect(handleManualKeyAdditionSpy).toHaveBeenCalledWith(123, 'prop-1');
        expect(postSlackAlertSpy).toHaveBeenCalledWith(
          '⚠️ Key dropped off for prop-1, but no checkout found for today. Unit vacant since Unknown.',
          'ny-ground-operations',
        );
      });

      it('should return early for unsupported event types', async () => {
        const unsupportedEvent = { type: 'UNKNOWN', keyId: 123 } as any;
        const getInternalNameSpy = jest.spyOn(
          service as any,
          'getInternalNameFromKeyId',
        );

        await service.handleKeycafeEvent(unsupportedEvent);

        expect(getInternalNameSpy).not.toHaveBeenCalled();
      });

      it('should return early when internal name not found', async () => {
        jest
          .spyOn(service as any, 'getInternalNameFromKeyId')
          .mockResolvedValue(null);
        const findReservationSpy = jest.spyOn(
          service as any,
          'findReservationByDate',
        );

        await service.handleKeycafeEvent(mockPickupEvent);

        expect(findReservationSpy).not.toHaveBeenCalled();
      });
    });
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('handleKeycafeEvent', () => {
    it('should handle PICKUP event', async () => {
      const event = {
        type: 'PICKUP',
        keyId: 123,
        dateCreated: new Date().toISOString(),
        bin: 'test-bin',
        boxSerialNumber: 'box-123',
        userId: 456,
      } as any;

      const getInternalNameSpy = jest
        .spyOn(service as any, 'getInternalNameFromKeyId')
        .mockResolvedValue('prop-1');
      const findReservationSpy = jest
        .spyOn(service as any, 'findReservationByDate')
        .mockResolvedValue({ reservation_id: 'res-1' });
      mockDataSource.query.mockResolvedValue([{ city: 'New York' }]);

      await service.handleKeycafeEvent(event);

      expect(getInternalNameSpy).toHaveBeenCalledWith(123);
      expect(findReservationSpy).toHaveBeenCalled();
    });

    it('should handle DROPOFF event', async () => {
      const event = {
        type: 'DROPOFF',
        keyId: 123,
        dateCreated: new Date().toISOString(),
        bin: 'test-bin',
        boxSerialNumber: 'box-123',
        userId: 456,
      } as any;

      const getInternalNameSpy = jest
        .spyOn(service as any, 'getInternalNameFromKeyId')
        .mockResolvedValue('prop-1');
      const findReservationSpy = jest
        .spyOn(service as any, 'findReservationByDate')
        .mockResolvedValue({ reservation_id: 'res-1' });
      mockDataSource.query.mockResolvedValue([{ city: 'New York' }]);

      await service.handleKeycafeEvent(event);

      expect(getInternalNameSpy).toHaveBeenCalledWith(123);
      expect(findReservationSpy).toHaveBeenCalled();
    });
  });

  describe('handleManualKeyAddition', () => {
    it('should create key mapping and mark key as dropped off', async () => {
      const keyId = 123;
      const propertyId = 'prop-1';

      keycafeMappingModel.findOne.mockResolvedValue(null);
      mockDataSource.query.mockResolvedValue([{ reservation_id: 'res-1' }]);
      const markKeyAsDroppedOffSpy = jest
        .spyOn(service as any, 'markKeyAsDroppedOff')
        .mockResolvedValue(undefined);

      await (service as any).handleManualKeyAddition(keyId, propertyId);

      expect(markKeyAsDroppedOffSpy).toHaveBeenCalledWith('res-1');
    });

    it('should handle case when no reservation found', async () => {
      const keyId = 123;
      const propertyId = 'prop-1';

      keycafeMappingModel.findOne.mockResolvedValue(null);
      mockDataSource.query.mockResolvedValue([]);

      await expect(
        (service as any).handleManualKeyAddition(keyId, propertyId),
      ).resolves.not.toThrow();
    });

    it('should handle existing key mapping', async () => {
      const keyId = 123;
      const propertyId = 'prop-1';

      keycafeMappingModel.findOne.mockResolvedValue({ keycafe_key_id: '123' });
      mockDataSource.query.mockResolvedValue([{ reservation_id: 'res-1' }]);
      const markKeyAsDroppedOffSpy = jest
        .spyOn(service as any, 'markKeyAsDroppedOff')
        .mockResolvedValue(undefined);

      await (service as any).handleManualKeyAddition(keyId, propertyId);

      expect(markKeyAsDroppedOffSpy).toHaveBeenCalledWith('res-1');
    });
  });

  describe('markKeyAsDroppedOff', () => {
    it('should update reservation table', async () => {
      const reservationId = 'res-123';

      await (service as any).markKeyAsDroppedOff(reservationId);

      expect(mockDataSource.query).toHaveBeenCalledWith(
        'UPDATE reservations SET key_cafe_dropped = 1 WHERE reservation_id = ?',
        [reservationId],
      );
    });
  });

  describe('markKeyAsAwaitingGuest', () => {
    it('should update reservation table', async () => {
      const reservationId = 'res-123';

      await (service as any).markKeyAsAwaitingGuest(reservationId);

      expect(mockDataSource.query).toHaveBeenCalledWith(
        expect.stringContaining(
          'UPDATE reservations SET key_cafe_awaiting_guest = 1',
        ),
        [reservationId],
      );
    });
  });

  describe('checkKeyDropoffCompliance', () => {
    beforeEach(() => {
      (mockMoment.tz as jest.Mock).mockReturnValue({
        format: jest.fn().mockReturnValue('2024-01-15'),
        hour: jest.fn().mockReturnValue(16), // 4 PM (after minimum time)
        isBefore: jest.fn().mockReturnValue(false),
      });
    });

    it('should process reservations and mark keys as dropped off', async () => {
      const mockReservations = [
        {
          reservation_id: 'res-123',
          property_id: 'prop-1',
          checkout_time: '11:00:00',
          city: 'new-york',
          key_cafe_dropped: 0,
          key_cafe_retrieved: 0,
        },
      ];

      mockDataSource.query.mockResolvedValue(mockReservations);
      keycafeMappingModel.findOne.mockResolvedValue({ keycafe_key_id: '123' });
      jest
        .spyOn(service as any, 'wasKeyDroppedOffToday')
        .mockResolvedValue(true);
      const markKeyAsDroppedOffSpy = jest
        .spyOn(service as any, 'markKeyAsDroppedOff')
        .mockResolvedValue(undefined);

      await service.checkKeyDropoffCompliance();

      expect(markKeyAsDroppedOffSpy).toHaveBeenCalledWith('res-123');
    });

    it('should skip processing before 4 PM', async () => {
      (mockMoment.tz as jest.Mock).mockReturnValue({
        format: jest.fn().mockReturnValue('2024-01-15'),
        hour: jest.fn().mockReturnValue(15), // 3 PM (before minimum time)
      });

      await service.checkKeyDropoffCompliance();

      expect(mockDataSource.query).not.toHaveBeenCalled();
    });
  });

  describe('checkKeyPreCheckinAvailability', () => {
    it('should process reservations and mark keys as awaiting guest', async () => {
      const mockReservations = [
        {
          reservation_id: 'res-123',
          property_id: 'prop-1',
          key_cafe_retrieved: 0,
          key_cafe_awaiting_guest: 0,
          city: 'new-york',
        },
      ];

      mockDataSource.query.mockResolvedValue(mockReservations);
      keycafeMappingModel.findOne.mockResolvedValue({ keycafe_key_id: '123' });
      jest
        .spyOn(service as any, 'wasKeyInBinAfter11AM')
        .mockResolvedValue(true);
      const markKeyAsAwaitingGuestSpy = jest
        .spyOn(service as any, 'markKeyAsAwaitingGuest')
        .mockResolvedValue(undefined);

      await service.checkKeyPreCheckinAvailability();

      expect(markKeyAsAwaitingGuestSpy).toHaveBeenCalledWith('res-123');
    });

    it('should detect key retrieval and update reservation', async () => {
      const mockReservations = [
        {
          reservation_id: 'res-123',
          property_id: 'prop-1',
          key_cafe_retrieved: 0,
          key_cafe_awaiting_guest: 1,
          city: 'new-york',
        },
      ];

      mockDataSource.query.mockResolvedValue(mockReservations);
      keycafeMappingModel.findOne.mockResolvedValue({ keycafe_key_id: '123' });
      jest.spyOn(service as any, 'wasKeyPickedUpToday').mockResolvedValue(true);

      await service.checkKeyPreCheckinAvailability();

      expect(mockDataSource.query).toHaveBeenCalledWith(
        expect.stringContaining(
          'UPDATE reservations SET key_cafe_retrieved = 1',
        ),
        ['res-123'],
      );
    });
  });

  describe('updateKeyStatesFromLogs', () => {
    beforeEach(() => {
      (mockMoment.tz as jest.Mock).mockReturnValue({
        format: jest.fn().mockReturnValue('2024-01-15'),
        hour: jest.fn().mockReturnValue(15),
        isBefore: jest.fn().mockReturnValue(false),
      });

      jest
        .spyOn(service as any, 'getKeyCafeIdFromInternalName')
        .mockResolvedValue('123');
      jest
        .spyOn(service as any, 'wasKeyDroppedOffToday')
        .mockResolvedValue(false);
      jest
        .spyOn(service as any, 'wasKeyInBinAfter11AM')
        .mockResolvedValue(false);
      jest
        .spyOn(service as any, 'wasKeyRetrievedByGuest')
        .mockResolvedValue(false);
      jest
        .spyOn(service as any, 'wasKeyPickedUpToday')
        .mockResolvedValue(false);
      jest
        .spyOn(service as any, 'markKeyAsDroppedOff')
        .mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'markKeyAsAwaitingGuest')
        .mockResolvedValue(undefined);
    });

    it('should update dropped off status when key was dropped off today', async () => {
      const mockReservations = [
        {
          reservation_id: 'res-1',
          property_id: 'prop-1',
          date_from: '2024-01-15',
          date_to: '2024-01-15',
          key_cafe_dropped: 0,
          key_cafe_retrieved: 0,
          key_cafe_awaiting_guest: 0,
          city: 'new-york',
        },
      ];

      mockDataSource.query.mockResolvedValueOnce(mockReservations);
      keycafeMappingModel.findOne.mockResolvedValue({ keycafe_key_id: '123' });
      jest
        .spyOn(service as any, 'wasKeyDroppedOffToday')
        .mockResolvedValue(true);
      jest
        .spyOn(service as any, 'markKeyAsDroppedOff')
        .mockResolvedValue(undefined);

      await (service as any).updateKeyStatesFromLogs();

      expect((service as any).markKeyAsDroppedOff).toHaveBeenCalledWith(
        'res-1',
      );
    });

    it('should update awaiting guest status when key is in bin after 11 AM', async () => {
      const mockReservations = [
        {
          reservation_id: 'res-1',
          property_id: 'prop-1',
          date_from: '2024-01-15',
          date_to: '2024-01-15',
          key_cafe_dropped: 1,
          key_cafe_retrieved: 0,
          key_cafe_awaiting_guest: 0,
          city: 'new-york',
        },
      ];

      mockDataSource.query.mockResolvedValueOnce(mockReservations);
      keycafeMappingModel.findOne.mockResolvedValue({ keycafe_key_id: '123' });
      jest
        .spyOn(service as any, 'wasKeyInBinAfter11AM')
        .mockResolvedValue(true);
      jest
        .spyOn(service as any, 'markKeyAsAwaitingGuest')
        .mockResolvedValue(undefined);

      await (service as any).updateKeyStatesFromLogs();

      expect((service as any).markKeyAsAwaitingGuest).toHaveBeenCalledWith(
        'res-1',
      );
    });

    it('should update retrieved status when key was retrieved by guest', async () => {
      const mockReservations = [
        {
          reservation_id: 'res-1',
          property_id: 'prop-1',
          date_from: '2024-01-15',
          date_to: '2024-01-15',
          key_cafe_dropped: 1,
          key_cafe_retrieved: 0,
          key_cafe_awaiting_guest: 1,
          city: 'new-york',
        },
      ];

      mockDataSource.query
        .mockResolvedValueOnce(mockReservations) // First call (SELECT)
        .mockResolvedValueOnce(undefined) // Second call (UPDATE reservations)
        .mockResolvedValueOnce(undefined); // Third call (UPDATE perm_res)
      keycafeMappingModel.findOne.mockResolvedValue({ keycafe_key_id: '123' });
      jest
        .spyOn(service as any, 'wasKeyRetrievedByGuest')
        .mockResolvedValue(true);

      await (service as any).updateKeyStatesFromLogs();

      expect(mockDataSource.query).toHaveBeenCalledWith(
        expect.stringContaining(
          'UPDATE reservations SET key_cafe_retrieved = 1',
        ),
        ['res-1'],
      );
      expect(mockDataSource.query).toHaveBeenCalledWith(
        expect.stringContaining(
          'UPDATE perm_res SET guest_arrived_summary = 1',
        ),
        ['res-1'],
      );
    });
  });

  describe('Enhanced Alert Logic with Occupancy Context', () => {
    beforeEach(() => {
      jest.spyOn(service as any, 'postSlackAlert').mockResolvedValue(undefined);
      mockDataSource.query.mockResolvedValue([{ city: 'new-york' }]);
    });

    describe('getUnitOccupancyContext', () => {
      it('should return occupied status with guest info for current reservation', async () => {
        const mockActiveReservation = {
          reservation_id: 'res-123',
          date_from: '2024-01-14',
          date_to: '2024-01-15',
          reservation_status: 'active',
          guest_name: 'John',
          guest_surname: 'Doe',
        };

        mockDataSource.query.mockResolvedValueOnce([mockActiveReservation]);

        // Use fake timers and set to 9 AM EST on Jan 15, 2024 (before 11 AM checkout cutoff)
        jest.useFakeTimers();
        jest.setSystemTime(new Date('2024-01-15T14:00:00.000Z')); // 9 AM EST = 2 PM UTC

        // Mock toLocaleString to return consistent EST time
        jest
          .spyOn(Date.prototype, 'toLocaleString')
          .mockImplementation(function (
            this: Date,
            locale?: string,
            options?: any,
          ) {
            if (options?.timeZone === 'America/New_York') {
              if (options?.hour === 'numeric' && options?.hour12 === false) {
                return '9'; // 9 AM
              }
              return '1/15/2024, 9:00:00 AM';
            }
            return this.toLocaleString(locale, options);
          });

        const result = await (service as any).getUnitOccupancyContext('prop-1');

        expect(result).toEqual({
          isOccupied: true,
          category: 'occupied',
          guestName: 'John Doe',
          checkoutDate: expect.any(String),
        });

        jest.useRealTimers();
        jest.restoreAllMocks();
      });

      it('should return arriving_today status for checkout day after 11 AM with new guest', async () => {
        const mockActiveReservation = {
          reservation_id: 'res-456',
          date_from: '2024-01-15',
          date_to: '2024-01-15',
          reservation_status: 'active',
          guest_name: 'Jane',
          guest_surname: 'Smith',
        };

        mockDataSource.query.mockResolvedValueOnce([mockActiveReservation]);

        // Use fake timers and set to 2 PM EST on Jan 15, 2024
        jest.useFakeTimers();
        jest.setSystemTime(new Date('2024-01-15T19:00:00.000Z')); // 2 PM EST = 7 PM UTC

        // Mock toLocaleString to return consistent EST time
        jest
          .spyOn(Date.prototype, 'toLocaleString')
          .mockImplementation(function (
            this: Date,
            locale?: string,
            options?: any,
          ) {
            if (options?.timeZone === 'America/New_York') {
              if (options?.hour === 'numeric' && options?.hour12 === false) {
                return '14'; // 2 PM
              }
              return '1/15/2024, 2:00:00 PM';
            }
            return this.toLocaleString(locale, options);
          });

        const result = await (service as any).getUnitOccupancyContext('prop-1');

        expect(result).toEqual({
          isOccupied: true,
          category: 'arriving_today',
          guestName: 'Jane Smith',
          checkoutDate: expect.any(String),
        });

        jest.useRealTimers();
        jest.restoreAllMocks();
      });

      it('should return vacant status with last checkout date when no active reservation', async () => {
        const mockLastCheckout = {
          last_checkout: '2024-01-10',
        };

        mockDataSource.query
          .mockResolvedValueOnce([]) // No active reservations
          .mockResolvedValueOnce([mockLastCheckout]); // Last checkout

        const result = await (service as any).getUnitOccupancyContext('prop-1');

        expect(result).toEqual({
          isOccupied: false,
          category: 'vacant',
          lastCheckoutDate: expect.any(String),
        });
      });

      it('should handle case with no reservations at all', async () => {
        mockDataSource.query
          .mockResolvedValueOnce([]) // No active reservations
          .mockResolvedValueOnce([]); // No past reservations

        const result = await (service as any).getUnitOccupancyContext('prop-1');

        expect(result).toEqual({
          isOccupied: false,
          category: 'vacant',
          lastCheckoutDate: 'Unknown',
        });
      });
    });

    describe('determineUnitCategory', () => {
      beforeEach(() => {
        // Use fake timers and set to 2 PM EST on Jan 15, 2024
        jest.useFakeTimers();
        jest.setSystemTime(new Date('2024-01-15T19:00:00.000Z')); // 2 PM EST = 7 PM UTC

        // Mock toLocaleString to return consistent EST time
        jest
          .spyOn(Date.prototype, 'toLocaleString')
          .mockImplementation(function (
            this: Date,
            locale?: string,
            options?: any,
          ) {
            if (options?.timeZone === 'America/New_York') {
              if (options?.hour === 'numeric' && options?.hour12 === false) {
                return '14'; // 2 PM
              }
              return '1/15/2024, 2:00:00 PM';
            }
            return this.toLocaleString(locale, options);
          });
      });

      afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
      });

      it('should return occupied for ongoing reservation', async () => {
        const unit = {
          reservation_id: 'res-1',
          reservation_status: 'active',
          date_from: '2024-01-14',
          date_to: '2024-01-16',
        };

        const result = (service as any).determineUnitCategory(unit);
        expect(result).toBe('occupied');
      });

      it('should return arriving_today for checkout day after 11 AM', async () => {
        const unit = {
          reservation_id: 'res-1',
          reservation_status: 'active',
          date_from: '2024-01-15',
          date_to: '2024-01-15',
        };

        const result = (service as any).determineUnitCategory(unit);
        expect(result).toBe('arriving_today');
      });

      it('should return occupied for checkout day before 11 AM', async () => {
        // Override the time for this specific test to return 9 AM EST
        jest.setSystemTime(new Date('2024-01-15T14:00:00.000Z')); // 9 AM EST = 2 PM UTC

        jest
          .spyOn(Date.prototype, 'toLocaleString')
          .mockImplementation(function (
            this: Date,
            locale?: string,
            options?: any,
          ) {
            if (options?.timeZone === 'America/New_York') {
              if (options?.hour === 'numeric' && options?.hour12 === false) {
                return '9'; // 9 AM
              }
              return '1/15/2024, 9:00:00 AM';
            }
            return this.toLocaleString(locale, options);
          });

        const unit = {
          reservation_id: 'res-1',
          reservation_status: 'active',
          date_from: '2024-01-14',
          date_to: '2024-01-15',
        };

        const result = (service as any).determineUnitCategory(unit);
        expect(result).toBe('occupied');
      });

      it('should return null for past reservations', async () => {
        const unit = {
          reservation_id: 'res-1',
          reservation_status: 'active',
          date_from: '2024-01-10',
          date_to: '2024-01-12',
        };

        const result = (service as any).determineUnitCategory(unit);
        expect(result).toBeNull();
      });
    });

    describe('Enhanced Alert Messages', () => {
      beforeEach(() => {
        jest
          .spyOn(service as any, 'getInternalNameFromKeyId')
          .mockResolvedValue('prop-1');
        mockDataSource.query.mockResolvedValue([{ city: 'new-york' }]);
      });

      it('should include occupancy context in DROPOFF event alert when no checkout found', async () => {
        // Mock getInternalNameFromKeyId
        jest
          .spyOn(service as any, 'getInternalNameFromKeyId')
          .mockResolvedValue('prop-1');

        // Mock findReservationByDate to return null (no checkout found)
        jest
          .spyOn(service as any, 'findReservationByDate')
          .mockResolvedValue(null);

        // Mock handleManualKeyAddition
        jest.spyOn(service, 'handleManualKeyAddition').mockResolvedValue();

        // Mock occupancy context
        jest
          .spyOn(service as any, 'getUnitOccupancyContext')
          .mockResolvedValue({
            isOccupied: true,
            category: 'occupied',
            guestName: 'John Doe',
            checkoutDate: 'Jan 15, 2024',
          });

        const postSlackAlertSpy = jest.spyOn(service as any, 'postSlackAlert');

        await service.handleKeycafeEvent({
          keyId: 123,
          type: 'DROPOFF',
          bin: 'test-bin',
          dateCreated: '2024-01-15T10:00:00Z',
          boxSerialNumber: 'box-123',
          userId: 456,
        } as any);

        expect(postSlackAlertSpy).toHaveBeenCalledWith(
          expect.stringContaining(
            'Unit currently occupied by John Doe, checkout Jan 15, 2024',
          ),
          'ny-ground-operations',
        );
      });

      it('should include vacant status in DROPOFF event alert', async () => {
        // Mock getInternalNameFromKeyId
        jest
          .spyOn(service as any, 'getInternalNameFromKeyId')
          .mockResolvedValue('prop-1');

        // Mock findReservationByDate to return null (no checkout found)
        jest
          .spyOn(service as any, 'findReservationByDate')
          .mockResolvedValue(null);

        // Mock handleManualKeyAddition
        jest.spyOn(service, 'handleManualKeyAddition').mockResolvedValue();

        // Mock occupancy context
        jest
          .spyOn(service as any, 'getUnitOccupancyContext')
          .mockResolvedValue({
            isOccupied: false,
            category: 'vacant',
            lastCheckoutDate: 'Jan 10, 2024',
          });

        const postSlackAlertSpy = jest.spyOn(service as any, 'postSlackAlert');

        await service.handleKeycafeEvent({
          keyId: 123,
          type: 'DROPOFF',
          bin: 'test-bin',
          dateCreated: '2024-01-15T10:00:00Z',
          boxSerialNumber: 'box-123',
          userId: 456,
        } as any);

        expect(postSlackAlertSpy).toHaveBeenCalledWith(
          expect.stringContaining('Unit vacant since Jan 10, 2024'),
          'ny-ground-operations',
        );
      });

      it('should handle database errors gracefully in occupancy context', async () => {
        // Mock database error
        mockDataSource.query.mockRejectedValue(
          new Error('Database connection failed'),
        );

        const result = await (service as any).getUnitOccupancyContext('prop-1');

        expect(result).toEqual({
          isOccupied: false,
          category: 'vacant',
          lastCheckoutDate: 'Unknown',
        });
      });
    });
  });
});
