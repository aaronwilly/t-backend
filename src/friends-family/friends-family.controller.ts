import {
  Controller,
  Get,
  Put,
  Body,
  Query,
  ParseIntPipe,
  ParseFloatPipe,
  ParseBoolPipe,
  BadRequestException,
} from '@nestjs/common';
import { FriendsFamilyService } from './friends-family.service';
import {
  FriendsFamilyReservationFilters,
  UpdateFriendsFamilyAmountDto,
} from './dto/friends-family-reservation.dto';

@Controller('friends-family')
export class FriendsFamilyController {
  constructor(private readonly friendsFamilyService: FriendsFamilyService) {}

  @Get('reservations')
  async getFriendsFamilyReservations(
    @Query('checkOutDateFrom') checkOutDateFrom?: string,
    @Query('checkOutDateTo') checkOutDateTo?: string,
    @Query('sentFriendsFamilyAmount', new ParseFloatPipe({ optional: true }))
    sentFriendsFamilyAmount?: number,
    @Query('hasFeedback', new ParseBoolPipe({ optional: true }))
    hasFeedback?: boolean,
    @Query('search') search?: string,
    @Query('showOnly') showOnly?: string,
    @Query('page', new ParseIntPipe({ optional: true })) page?: number,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
  ) {
    const filters: FriendsFamilyReservationFilters = {
      checkOutDateFrom,
      checkOutDateTo,
      sentFriendsFamilyAmount,
      hasFeedback,
      search,
      showOnly,
      page,
      limit,
    };

    return this.friendsFamilyService.getFriendsFamilyReservations(filters);
  }

  @Put('reservations/amount')
  async updateFriendsFamilyAmount(
    @Body() updateDto: UpdateFriendsFamilyAmountDto,
  ) {
    if (!updateDto.reservationId) {
      throw new BadRequestException('Reservation ID is required');
    }

    if (updateDto.amount < 0) {
      throw new BadRequestException(
        'Sent friends family amount cannot be negative',
      );
    }

    return this.friendsFamilyService.updateFriendsFamilyAmount(updateDto);
  }
}
