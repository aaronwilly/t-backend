import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Delete,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { ZendeskReservationDetailsService } from './zendesk-reservation-details.service';
import { ReservationPaymentsResponseDto } from './dto/payment-response.dto';
import {
  CreateAdditionalGuestDto,
  UpdateAdditionalGuestDto,
  AdditionalGuestResponseDto,
} from './dto/additional-guest.dto';

@ApiTags('Zendesk Reservation Details')
@Controller('zendesk-reservations')
export class ZendeskReservationDetailsController {
  constructor(
    private readonly reservationDetailsService: ZendeskReservationDetailsService,
  ) {}

  @Get(':reservation_id/details')
  @ApiOperation({ summary: 'Get full reservation detail payload' })
  async getDetails(@Param('reservation_id') reservationId: string) {
    return await this.reservationDetailsService.getReservationDetail(
      reservationId,
    );
  }

  @Get(':reservationId')
  async getReservationEditDetails(
    @Param('reservationId') reservationId: string,
  ) {
    return this.reservationDetailsService.getEditReservationData(reservationId);
  }

  @Patch(':reservationId/field')
  async updateReservationField(
    @Param('reservationId') reservationId: string,
    @Body()
    body: { table: string; field: string; value: any; user_id?: string },
  ) {
    return this.reservationDetailsService.updateReservationField(
      reservationId,
      body,
    );
  }

  @Get(':reservationId/payments')
  @ApiOperation({
    summary: 'Get payments for reservation grouped by status with sums',
  })
  @ApiResponse({
    status: 200,
    description: 'Payment summary with net amounts (after refunds)',
    type: ReservationPaymentsResponseDto,
  })
  async getReservationPayments(
    @Param('reservationId') reservationId: string,
  ): Promise<ReservationPaymentsResponseDto> {
    return this.reservationDetailsService.getReservationPayments(reservationId);
  }

  @Post(':reservationId/payments/sync-already-paid')
  @ApiOperation({ summary: 'Sync already_paid to sum of succeeded payments' })
  async syncAlreadyPaid(
    @Param('reservationId') reservationId: string,
    @Body() body: { apiKeyId?: string },
  ) {
    return this.reservationDetailsService.syncAlreadyPaidToSucceededSum(
      reservationId,
      body?.apiKeyId,
    );
  }

  @Post(':reservationId/payments/update-already-paid')
  @ApiOperation({
    summary:
      'Update already_paid with warnings if not equal to sum of succeeded payments',
  })
  async updateAlreadyPaid(
    @Param('reservationId') reservationId: string,
    @Body()
    body: {
      amount: number;
      confirm?: boolean;
      operation?: 'plus' | 'minus';
      apiKeyId?: string;
    },
  ) {
    return this.reservationDetailsService.updateAlreadyPaidWithChecks(
      reservationId,
      body.amount,
      body.confirm ?? false,
      body.operation,
      body.apiKeyId,
    );
  }

  // Additional Guest Management Endpoints
  @Get(':reservationId/additional-guests')
  @ApiOperation({ summary: 'Get all additional guests for a reservation' })
  @ApiResponse({
    status: 200,
    description: 'List of additional guests',
    type: [AdditionalGuestResponseDto],
  })
  async getAdditionalGuests(
    @Param('reservationId') reservationId: string,
  ): Promise<AdditionalGuestResponseDto[]> {
    return this.reservationDetailsService.getAdditionalGuests(reservationId);
  }

  @Post(':reservationId/additional-guests')
  @ApiOperation({ summary: 'Add a new additional guest to a reservation' })
  @ApiResponse({
    status: 201,
    description: 'Additional guest created successfully',
    type: AdditionalGuestResponseDto,
  })
  async addAdditionalGuest(
    @Param('reservationId') reservationId: string,
    @Body() guestData: CreateAdditionalGuestDto,
  ): Promise<AdditionalGuestResponseDto> {
    return this.reservationDetailsService.addAdditionalGuest(
      reservationId,
      guestData,
    );
  }

  @Patch(':reservationId/additional-guests/:guestId')
  @ApiOperation({ summary: 'Update an additional guest' })
  @ApiResponse({
    status: 200,
    description: 'Additional guest updated successfully',
    type: AdditionalGuestResponseDto,
  })
  async updateAdditionalGuest(
    @Param('reservationId') reservationId: string,
    @Param('guestId') guestId: string,
    @Body() guestData: UpdateAdditionalGuestDto,
  ): Promise<AdditionalGuestResponseDto> {
    return this.reservationDetailsService.updateAdditionalGuest(
      reservationId,
      parseInt(guestId),
      guestData,
    );
  }

  @Delete(':reservationId/additional-guests/:guestId')
  @ApiOperation({ summary: 'Remove an additional guest from a reservation' })
  @ApiResponse({
    status: 200,
    description: 'Additional guest removed successfully',
  })
  async removeAdditionalGuest(
    @Param('reservationId') reservationId: string,
    @Param('guestId') guestId: string,
  ): Promise<{ success: boolean }> {
    return this.reservationDetailsService.removeAdditionalGuest(
      reservationId,
      parseInt(guestId),
    );
  }

  @Post(':userId')
  @ApiOperation({ summary: 'Get reservations by user IDs' })
  @ApiResponse({ status: 200, description: 'Reservations by user IDs' })
  async getReservationsByUserIds(@Param('userId') userId: number) {
    return this.reservationDetailsService.getReservationsByUserId(userId);
  }
}
