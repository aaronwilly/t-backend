import { Test, TestingModule } from '@nestjs/testing';
import { FriendsFamilyController } from './friends-family.controller';
import { FriendsFamilyService } from './friends-family.service';

describe('FriendsFamilyController', () => {
  let controller: FriendsFamilyController;
  let service: FriendsFamilyService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [FriendsFamilyController],
      providers: [FriendsFamilyService],
    }).compile();

    controller = module.get<FriendsFamilyController>(FriendsFamilyController);
    service = module.get<FriendsFamilyService>(FriendsFamilyService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('getFriendsFamilyReservations', () => {
    it('should return friends family reservations with default filters', async () => {
      const result = await controller.getFriendsFamilyReservations();
      expect(result).toHaveProperty('data');
      expect(result).toHaveProperty('total');
      expect(result).toHaveProperty('page');
      expect(result).toHaveProperty('limit');
      expect(Array.isArray(result.data)).toBe(true);
    });

    it('should apply filters correctly', async () => {
      const result = await controller.getFriendsFamilyReservations(
        undefined,
        undefined,
        0,
        false,
        1,
        5,
      );
      expect(result.data.length).toBeLessThanOrEqual(5);
      expect(result.page).toBe(1);
      expect(result.limit).toBe(5);
    });
  });

  describe('updateFriendsFamilyAmount', () => {
    it('should update friends family amount', async () => {
      const updateDto = {
        reservationId: 'FF-1001',
        sentFriendsFamilyAmount: 100.0,
      };
      const result = await controller.updateFriendsFamilyAmount(updateDto);
      expect(result.sentFriendsFamilyAmount).toBe(100.0);
      expect(result.reservationId).toBe('FF-1001');
    });

    it('should throw error for negative amount', async () => {
      const updateDto = {
        reservationId: 'FF-1001',
        sentFriendsFamilyAmount: -50.0,
      };
      await expect(
        controller.updateFriendsFamilyAmount(updateDto),
      ).rejects.toThrow('Sent friends family amount cannot be negative');
    });

    it('should throw error for missing reservation ID', async () => {
      const updateDto = {
        reservationId: '',
        sentFriendsFamilyAmount: 100.0,
      };
      await expect(
        controller.updateFriendsFamilyAmount(updateDto),
      ).rejects.toThrow('Reservation ID is required');
    });
  });
});
