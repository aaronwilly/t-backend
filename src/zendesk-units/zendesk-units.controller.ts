import {
  Controller,
  Get,
  Query,
  UseGuards,
  Put,
  Body,
  Param,
  NotFoundException,
} from '@nestjs/common';
import { ZendeskUnitsService } from './zendesk-units.service';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
  ApiQuery,
  ApiBody,
  ApiParam,
} from '@nestjs/swagger';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { GetUser } from 'src/decorators/get-user.decorator';
import { JwtSimplifiedGuard } from 'src/reservation-history/auth/jwt-simplified.guard';
import {
  UpdatePrimaryGuestCityFitnessDto,
  UpdateAdditionalGuestCityFitnessDto,
} from './dto/update-city-fitness.dto';

@ApiTags('Zendesk Units')
@ApiBearerAuth()
@UseGuards(JwtSimplifiedGuard)
@UseGuards(RolesGuard)
@Controller('zendesk-units')
export class ZendeskUnitsController {
  constructor(private readonly service: ZendeskUnitsService) {}

  @Get('current')
  @ApiOperation({ summary: 'Get currently occupied units for user buildings' })
  @ApiResponse({ status: 200, description: 'List of current unit occupants' })
  @ApiQuery({
    name: 'building',
    required: false,
    description:
      'Optional building name to filter units. If not provided, returns units from all user buildings.',
    example: 'Parkside',
  })
  @ApiQuery({
    name: 'filterCityFitness',
    required: false,
    type: Boolean,
    description:
      'If true, only shows residents/reservations where at least one guest has City Fitness membership. Shows entire reservation if ANY guest qualifies. Default: false (shows all residents)',
    example: true,
  })
  async getCurrentUnits(
    @GetUser() user,
    @Query('building') building?: string,
    @Query('filterCityFitness') filterCityFitness?: string,
  ) {
    const filterFitness = filterCityFitness === 'true';
    return this.service.getAllUnitsWithReservations(
      user,
      building,
      undefined, // showAllResidents parameter removed (always show all by default)
      filterFitness,
    );
  }

  @Get('reservation/:reservationId')
  @ApiOperation({ summary: 'Get reservation details with guests' })
  @ApiResponse({ status: 200, description: 'Reservation details with guests' })
  @ApiResponse({ status: 404, description: 'Reservation not found' })
  @ApiParam({
    name: 'reservationId',
    description: 'Reservation ID',
    example: '144112934',
  })
  async getReservationWithGuests(
    @Param('reservationId') reservationId: string,
  ) {
    const result = await this.service.getReservationWithGuests(reservationId);
    if (!result) {
      throw new NotFoundException('Reservation not found');
    }
    return result;
  }

  @Put('primary-guest/city-fitness')
  @ApiOperation({
    summary:
      'Update City Fitness status for primary guest (in reservations table)',
  })
  @ApiResponse({
    status: 200,
    description: 'Primary guest City Fitness status updated successfully',
  })
  @ApiResponse({ status: 404, description: 'Reservation not found' })
  @ApiBody({ type: UpdatePrimaryGuestCityFitnessDto })
  async updatePrimaryGuestCityFitness(
    @Body() dto: UpdatePrimaryGuestCityFitnessDto,
  ) {
    const result = await this.service.updatePrimaryGuestCityFitness(
      dto.reservationId,
      dto.isCityFitnessGuest,
    );

    if (!result.success) {
      throw new NotFoundException(result.message);
    }

    return result;
  }

  @Put('guest/city-fitness')
  @ApiOperation({
    summary: 'Update City Fitness status for an additional guest',
  })
  @ApiResponse({
    status: 200,
    description: 'City Fitness status updated successfully',
  })
  @ApiResponse({ status: 404, description: 'Guest not found' })
  @ApiBody({ type: UpdateAdditionalGuestCityFitnessDto })
  async updateAdditionalGuestCityFitness(
    @Body() dto: UpdateAdditionalGuestCityFitnessDto,
  ) {
    const result = await this.service.updateAdditionalGuestCityFitness(
      dto.guestId,
      dto.isCityFitnessGuest,
    );

    if (!result.success) {
      throw new NotFoundException(result.message);
    }

    return result;
  }
}
