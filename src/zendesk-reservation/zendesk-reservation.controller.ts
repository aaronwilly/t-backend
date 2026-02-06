import {
  Controller,
  Get,
  Post,
  Query,
  Body,
  UseGuards,
  Res,
  HttpException,
  HttpStatus,
  Req,
  Param,
  Patch,
  Delete,
  Put,
  HttpCode,
  BadRequestException,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiExtraModels,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { ZendeskReservationsService } from './zendesk-reservation.service';
import { CreateReservationDto } from './dto/create-reservation.dto';
import { ModifyReservationDto } from './dto/modify-reservation.dto';
import {
  GetQuoteResponseDto,
  CancellationQuoteResponseDto,
  GetQuote2Dto,
  CancellationRequestDto,
  GetCreationQuoteDto,
  CreationQuoteResponseDto,
} from './dto/get-quote.dto';
import { ManageBlockReservationDto } from './dto/manage-block-reservation.dto';

import { JwtSimplifiedGuard } from 'src/reservation-history/auth/jwt-simplified.guard';
import { FindLinkableBlocksDto } from './dto/reservation.dto';
import { ReservationQuoteService } from './zendesk-modification-qoute.service';
import { ReservationModificationService } from './zendesk-modification-reservation.service';
import { ApiKeyOrJwtGuard } from 'src/auth/guards/api-key-or-jwt.guard';
import {
  CreateReservationViewDto,
  UpdateReservationViewDto,
  ReservationViewDto,
  ReservationViewsResponseDto,
  SaveAsReservationViewDto,
} from './dto/reservation-view.dto';

@ApiTags('Zendesk Reservations')
@ApiBearerAuth()
@ApiExtraModels(
  GetQuoteResponseDto,
  CancellationQuoteResponseDto,
  CreationQuoteResponseDto,
)
@Controller('zendesk-reservations')
export class ZendeskReservationsController {
  constructor(
    private readonly service: ZendeskReservationsService,
    private readonly qouteService: ReservationQuoteService,
    private readonly modifyService: ReservationModificationService,
  ) {}

  @UseGuards(JwtSimplifiedGuard)
  @Get('for-modify')
  @ApiOperation({ summary: 'Get all reservations for modification' })
  @ApiResponse({
    status: 200,
    description: 'All reservations for modification',
  })
  async getAllReservationsForModify() {
    return this.service.getAllReservationsForModify();
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get()
  @ApiOperation({ summary: 'Get paginated reservations' })
  @ApiResponse({ status: 200, description: 'Paginated reservations array' })
  async getReservations(
    @Query('cities') cities?: string[],
    @Query('checkinFrom') checkinFrom?: string,
    @Query('checkinTo') checkinTo?: string,
    @Query('checkoutFrom') checkoutFrom?: string,
    @Query('checkoutTo') checkoutTo?: string,
    @Query('resDateFrom') resDateFrom?: string,
    @Query('resDateTo') resDateTo?: string,
    @Query('createdFrom') createdFrom?: string,
    @Query('createdTo') createdTo?: string,
    @Query('createdAt') createdAt?: string,
    @Query('search') search?: string,
    @Query('showOnly') showOnly?: string[],
    @Query('status') status?: string,
    @Query('losMin') losMin?: number,
    @Query('losMax') losMax?: number,
    @Query('checkedIn') checkedIn?: 'yes' | 'no',
    @Query('vrboFeeWaived') vrboFeeWaived?: 'yes' | 'no',
    @Query('isBanned') isBanned?: 'yes' | 'no',
    @Query('channels') channels?: string[],
    @Query('listings') listings?: string[],
    @Query('buildings') buildings?: string[],
    @Query('sortOrder') sortOrder?: string,
    @Query('userId') user_id?: string,
    @Query('page') page = 1,
    @Query('limit') limit = 10,
  ) {
    return this.service.getReservations({
      cities,
      checkinFrom,
      checkinTo,
      checkoutFrom,
      checkoutTo,
      resDateFrom,
      resDateTo,
      createdFrom,
      createdTo,
      createdAt,
      search,
      showOnly,
      status,
      losMin,
      losMax,
      checkedIn,
      vrboFeeWaived,
      isBanned,
      channels,
      listings,
      buildings,
      sortOrder,
      user_id,
      page: +page,
      limit: +limit,
    });
  }

  @UseGuards(JwtSimplifiedGuard)
  @Post('views')
  @ApiOperation({
    summary: 'Create a new reservation view',
    description: 'Create a saved view with filters for reservations',
  })
  @ApiResponse({
    status: 201,
    description: 'Reservation view created successfully',
    type: ReservationViewDto,
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  async createReservationView(
    @Body() createReservationViewDto: CreateReservationViewDto,
  ): Promise<ReservationViewDto> {
    return this.service.createReservationView(createReservationViewDto);
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('views')
  @ApiOperation({
    summary: 'Get all reservation views',
    description: 'Retrieve all saved reservation views',
  })
  @ApiResponse({
    status: 200,
    description: 'Reservation views retrieved successfully',
    type: ReservationViewsResponseDto,
  })
  async getAllReservationViews(): Promise<ReservationViewsResponseDto> {
    return this.service.getAllReservationViews();
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('views/:id')
  @ApiOperation({ summary: 'Get reservation view by ID' })
  @ApiParam({ name: 'id', description: 'Reservation view ID' })
  @ApiResponse({
    status: 200,
    description: 'Reservation view retrieved successfully',
    type: ReservationViewDto,
  })
  @ApiResponse({ status: 404, description: 'Reservation view not found' })
  @ApiResponse({ status: 400, description: 'Invalid ID parameter' })
  async getReservationViewById(
    @Param('id') id: string,
  ): Promise<ReservationViewDto> {
    const parsedId = parseInt(id, 10);
    if (isNaN(parsedId)) {
      throw new BadRequestException('Invalid reservation view ID provided');
    }
    return this.service.getReservationViewById(parsedId);
  }

  @UseGuards(JwtSimplifiedGuard)
  @Put('views/:id')
  @ApiOperation({
    summary: 'Update reservation view',
    description: 'Update an existing reservation view',
  })
  @ApiParam({ name: 'id', description: 'Reservation view ID' })
  @ApiResponse({
    status: 200,
    description: 'Reservation view updated successfully',
    type: ReservationViewDto,
  })
  @ApiResponse({ status: 404, description: 'Reservation view not found' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  async updateReservationView(
    @Param('id') id: string,
    @Body() updateReservationViewDto: UpdateReservationViewDto,
  ): Promise<ReservationViewDto> {
    const parsedId = parseInt(id, 10);
    if (isNaN(parsedId)) {
      throw new BadRequestException('Invalid reservation view ID provided');
    }
    return this.service.updateReservationView(
      parsedId,
      updateReservationViewDto,
    );
  }

  @UseGuards(JwtSimplifiedGuard)
  @Post('views/:id/save-as')
  @ApiOperation({
    summary: 'Save existing reservation view as a new view',
    description:
      'Creates a new reservation view based on an existing one. You can override filters, name, description, etc.',
  })
  @ApiParam({
    name: 'id',
    description: 'Source reservation view ID to duplicate',
  })
  @ApiResponse({
    status: 201,
    description: 'New reservation view created successfully',
    type: ReservationViewDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Source reservation view not found',
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  async saveAsReservationView(
    @Param('id') id: string,
    @Body() saveAsDto: SaveAsReservationViewDto,
  ): Promise<ReservationViewDto> {
    const parsedId = parseInt(id, 10);
    if (isNaN(parsedId)) {
      throw new BadRequestException('Invalid reservation view ID provided');
    }
    return this.service.saveAsReservationView(parsedId, saveAsDto);
  }

  @UseGuards(JwtSimplifiedGuard)
  @Delete('views/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete reservation view' })
  @ApiParam({ name: 'id', description: 'Reservation view ID' })
  @ApiResponse({
    status: 204,
    description: 'Reservation view deleted successfully',
  })
  @ApiResponse({ status: 404, description: 'Reservation view not found' })
  @ApiResponse({ status: 400, description: 'Invalid ID parameter' })
  async deleteReservationView(@Param('id') id: string): Promise<void> {
    const parsedId = parseInt(id, 10);
    if (isNaN(parsedId)) {
      throw new BadRequestException('Invalid reservation view ID provided');
    }
    return this.service.deleteReservationView(parsedId);
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('views/:id/reservations')
  @ApiOperation({
    summary: 'Get reservations by view',
    description: 'Retrieve reservations filtered by a saved view',
  })
  @ApiParam({ name: 'id', description: 'Reservation view ID' })
  @ApiResponse({
    status: 200,
    description: 'Reservations retrieved successfully',
  })
  @ApiResponse({ status: 404, description: 'Reservation view not found' })
  @ApiResponse({ status: 400, description: 'Invalid ID parameter' })
  async getReservationsByView(
    @Param('id') id: string,
    @Query('cities') cities?: string[],
    @Query('checkinFrom') checkinFrom?: string,
    @Query('checkinTo') checkinTo?: string,
    @Query('checkoutFrom') checkoutFrom?: string,
    @Query('checkoutTo') checkoutTo?: string,
    @Query('resDateFrom') resDateFrom?: string,
    @Query('resDateTo') resDateTo?: string,
    @Query('createdFrom') createdFrom?: string,
    @Query('createdTo') createdTo?: string,
    @Query('createdAt') createdAt?: string,
    @Query('search') search?: string,
    @Query('showOnly') showOnly?: string[],
    @Query('status') status?: string,
    @Query('losMin') losMin?: number,
    @Query('losMax') losMax?: number,
    @Query('checkedIn') checkedIn?: 'yes' | 'no',
    @Query('vrboFeeWaived') vrboFeeWaived?: 'yes' | 'no',
    @Query('isBanned') isBanned?: 'yes' | 'no',
    @Query('channels') channels?: string[],
    @Query('listings') listings?: string[],
    @Query('buildings') buildings?: string[],
    @Query('sortOrder') sortOrder?: string,
    @Query('userId') user_id?: string,
    @Query('page') page = 1,
    @Query('limit') limit = 10,
  ) {
    const parsedId = parseInt(id, 10);
    if (isNaN(parsedId)) {
      throw new BadRequestException('Invalid reservation view ID provided');
    }

    return this.service.getReservationsByView(parsedId, {
      cities,
      checkinFrom,
      checkinTo,
      checkoutFrom,
      checkoutTo,
      resDateFrom,
      resDateTo,
      createdFrom,
      createdTo,
      createdAt,
      search,
      showOnly,
      status,
      losMin,
      losMax,
      checkedIn,
      vrboFeeWaived,
      isBanned,
      channels,
      listings,
      buildings,
      sortOrder,
      user_id,
      page: +page,
      limit: +limit,
    });
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('by-listing')
  @ApiOperation({ summary: 'Get paginated reservations' })
  @ApiResponse({ status: 200, description: 'Paginated reservations array' })
  async getSingleListingReservations(
    @Query('cities') cities?: string[],
    @Query('checkinFrom') checkinFrom?: string,
    @Query('checkinTo') checkinTo?: string,
    @Query('checkoutFrom') checkoutFrom?: string,
    @Query('checkoutTo') checkoutTo?: string,
    @Query('resDateFrom') resDateFrom?: string,
    @Query('resDateTo') resDateTo?: string,
    @Query('createdFrom') createdFrom?: string,
    @Query('createdTo') createdTo?: string,
    @Query('createdAt') createdAt?: string,
    @Query('search') search?: string,
    @Query('showOnly') showOnly?: string[],
    @Query('status') status?: string,
    @Query('losMin') losMin?: number,
    @Query('losMax') losMax?: number,
    @Query('checkedIn') checkedIn?: 'yes' | 'no',
    @Query('vrboFeeWaived') vrboFeeWaived?: 'yes' | 'no',
    @Query('isBanned') isBanned?: 'yes' | 'no',
    @Query('channels') channels?: string[],
    @Query('listings') listings?: string[],
    @Query('buildings') buildings?: string[],
    @Query('sortOrder') sortOrder?: string,
    @Query('userId') user_id?: string,
    @Query('page') page = 1,
    @Query('limit') limit = 10,
    @Query('listingName') listingName?: string,
  ) {
    return this.service.getSingleListingReservation(
      {
        cities,
        checkinFrom,
        checkinTo,
        checkoutFrom,
        checkoutTo,
        resDateFrom,
        resDateTo,
        createdFrom,
        createdTo,
        createdAt,
        search,
        showOnly,
        status,
        losMin,
        losMax,
        checkedIn,
        vrboFeeWaived,
        isBanned,
        channels,
        listings,
        buildings,
        sortOrder,
        user_id,
        page: +page,
        limit: +limit,
      },
      listingName,
    );
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('filters')
  @ApiOperation({
    summary: 'Get unique filter options (channels, listings, buildings)',
  })
  @ApiResponse({ status: 200, description: 'Filter options' })
  async getReservationFilters() {
    return this.service.getReservationFilterOptions();
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('property-listing-names')
  @ApiOperation({ summary: 'Get property listing names' })
  @ApiResponse({
    status: 200,
    description: 'Property listing names retrieved successfully',
    schema: {
      type: 'object',
      additionalProperties: {
        type: 'string',
      },
    },
  })
  async getPropertyListingNames() {
    return this.service.getPropertyListingNames();
  }

  @UseGuards(JwtSimplifiedGuard)
  @Post('create')
  @ApiOperation({ summary: 'Create a new reservation' })
  @ApiResponse({
    status: 201,
    description: 'Reservation created successfully',
  })
  @ApiResponse({ status: 400, description: 'Bad Request' })
  async createReservation(
    @Req() req: any,
    @Body() createReservationDto: CreateReservationDto,
  ) {
    console.log(req.user);
    return this.service.createReservation(
      createReservationDto,
      req.user?.email,
    );
  }

  @UseGuards(JwtSimplifiedGuard)
  @Post('modify')
  @ApiOperation({ summary: 'Modify an existing reservation' })
  @ApiResponse({
    status: 200,
    description: 'Reservation modified successfully',
    schema: {
      type: 'object',
      properties: {
        statusCode: { type: 'number', example: 200 },
        body: {
          type: 'object',
          properties: {
            message: { type: 'string', example: 'success' },
            breakdown: {
              type: 'object',
              description: 'Detailed breakdown of the modification',
            },
          },
        },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Bad Request' })
  @ApiResponse({ status: 501, description: 'Not Supported' })
  async modifyReservation(
    @Body() modifyReservationDto: ModifyReservationDto,
    @Res() res: any,
    @Req() req: any,
  ) {
    const result = await this.modifyService.modifyReservation(
      modifyReservationDto,
      req.user.email,
    );

    // Set the HTTP status code based on the service response
    return res.status(result.statusCode).json(result);
  }

  @Post('get-quote')
  @ApiOperation({ summary: 'Get modification cost quote' })
  @ApiResponse({
    status: 200,
    description: 'Quote calculated successfully',
    schema: {
      oneOf: [
        { $ref: getSchemaPath(GetQuoteResponseDto) },
        { $ref: getSchemaPath(CancellationQuoteResponseDto) },
      ],
    },
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 404, description: 'Reservation not found' })
  @ApiResponse({ status: 500, description: 'Internal server error' })
  async getModificationQuote(
    @Body() getQuoteDto: GetQuote2Dto,
  ): Promise<GetQuoteResponseDto | CancellationQuoteResponseDto | any> {
    try {
      return await this.qouteService.getQuote(getQuoteDto);
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      console.error('Unexpected error in get-quote:', error);
      throw new HttpException(
        'Internal server error',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post('get-creation-quote')
  @ApiOperation({
    summary: 'Get creation cost quote (new reservation)',
    description:
      'Supports authentication via x-api-key header OR Bearer token in Authorization header',
  })
  @ApiResponse({
    status: 200,
    description: 'Creation quote calculated successfully',
    schema: { $ref: getSchemaPath(CreationQuoteResponseDto) },
  })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized - Invalid or missing authentication credentials',
  })
  @ApiResponse({ status: 500, description: 'Internal server error' })
  async getCreationQuote(
    @Body() dto: GetCreationQuoteDto,
  ): Promise<CreationQuoteResponseDto> {
    try {
      return await this.qouteService.getCreationQuote(dto);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      console.error('Unexpected error in get-creation-quote:', error);
      throw new HttpException(
        'Internal server error',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @UseGuards(JwtSimplifiedGuard)
  @Post('manage-block')
  @ApiOperation({ summary: 'Manage block reservation (update or delete)' })
  @ApiResponse({
    status: 200,
    description: 'Block reservation managed successfully',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        message: {
          type: 'string',
          example: 'Block reservation updated successfully',
        },
        reservationId: { type: 'string', example: 'BLK123456' },
        action: { type: 'string', example: 'update' },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Bad Request' })
  @ApiResponse({ status: 404, description: 'Block reservation not found' })
  @ApiResponse({ status: 500, description: 'Internal server error' })
  async manageBlockReservation(
    @Body() manageBlockReservationDto: ManageBlockReservationDto,
    @Req() req,
  ) {
    return this.service.manageBlockReservation(
      manageBlockReservationDto,
      req.user.email,
    );
  }
  @UseGuards(JwtSimplifiedGuard)
  @Get('linkable-blocks')
  async getLinkableBlocks(@Query() dto: FindLinkableBlocksDto) {
    return this.service.findLinkableBlocks(dto);
  }

  @ApiResponse({ status: 400, description: 'Bad Request' })
  @ApiResponse({ status: 404, description: 'Autoassigner subunit not found' })
  @ApiResponse({ status: 500, description: 'Internal server error' })
  @UseGuards(JwtSimplifiedGuard)
  @Post('get-auto-assigned-subunit')
  async getAutoAssignedSubunit(@Req() req: any, @Body() body: any) {
    return this.service.getAutoAssignerSubunit(body, req.user?.email);
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('online-customer-service')
  @ApiOperation({ summary: 'Get online customer service agents' })
  @ApiResponse({
    status: 200,
    description:
      'List of online customer service agents with their status and details',
  })
  async getOnlineCustomerService() {
    return this.service.getOnlineCustomerService();
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('online-customer-service/work-schedules/:email')
  @ApiOperation({
    summary:
      'Get work schedule for a specific user (lazy-loaded for performance)',
  })
  async getUserWorkSchedule(@Param('email') email: string) {
    try {
      return await this.service.getUserWorkScheduleForUser(email);
    } catch (error) {
      throw new HttpException(
        `Failed to get work schedule for ${email}: ${error.message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @UseGuards(JwtSimplifiedGuard)
  @Post('cancel-reservation')
  @ApiOperation({
    summary:
      'Cancel a reservation with enhanced fee calculation and refund logic',
  })
  @ApiResponse({
    status: 200,
    description: 'Reservation cancelled successfully',
    schema: {
      type: 'object',
      properties: {
        statusCode: { type: 'number', example: 200 },
        body: {
          type: 'object',
          properties: {
            message: { type: 'string', example: 'success' },
            breakdown: {
              type: 'object',
              properties: {
                status_code: { type: 'number', example: 200 },
                message: { type: 'string', example: 'success' },
                cancellation_fee: { type: 'number', example: 500 },
                refund_amount: { type: 'number', example: 1000 },
                original_client_price: { type: 'number', example: 1500 },
                already_paid: { type: 'number', example: 1500 },
                days_before_checkin: { type: 'number', example: 15 },
                cancellation_policy_applied: {
                  type: 'string',
                  example: '50% cancellation fee',
                },
                calculated_fee_before_cap: { type: 'number', example: 750 },
                nightly_rate: { type: 'number', example: 150 },
                max_fee_cap: { type: 'number', example: 1050 },
              },
            },
          },
        },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Bad Request' })
  @ApiResponse({ status: 404, description: 'Reservation not found' })
  @ApiResponse({ status: 500, description: 'Internal server error' })
  async cancelReservation(
    @Body() cancellationRequestDto: CancellationRequestDto,
    @Req() req: any,
  ) {
    return this.service.processCancellationRequest(
      cancellationRequestDto,
      req.user.email,
    );
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('rentals-united/:reservationId')
  @ApiOperation({
    summary: 'Get reservation details from Rentals United API',
    description:
      'Test endpoint to fetch reservation details directly from Rentals United API using reservation ID',
  })
  @ApiResponse({
    status: 200,
    description: 'Reservation details from Rentals United',
    schema: {
      type: 'object',
      properties: {
        statusCode: { type: 'number', example: 200 },
        data: {
          type: 'object',
          properties: {
            Pull_GetReservationByID_RS: {
              type: 'object',
              properties: {
                Status: { type: 'array' },
                Reservation: { type: 'array' },
              },
            },
          },
        },
        message: {
          type: 'string',
          example: 'Reservation details fetched successfully',
        },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Bad Request' })
  @ApiResponse({ status: 404, description: 'Reservation not found' })
  @ApiResponse({ status: 500, description: 'Internal server error' })
  async getReservationFromRentalsUnited(
    @Param('reservationId') reservationId: string,
    @Query('apiKeyId') apiKeyId?: string,
  ) {
    try {
      if (!reservationId) {
        throw new HttpException(
          'Reservation ID is required',
          HttpStatus.BAD_REQUEST,
        );
      }

      const reservationData = await this.modifyService.getRUReservation(
        reservationId,
        apiKeyId,
      );

      return {
        statusCode: 200,
        data: reservationData,
        message: 'Reservation details fetched successfully from Rentals United',
      };
    } catch (error) {
      throw new HttpException(
        `Failed to fetch reservation details: ${error.message}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @Get(':reservationId/high-risk-status')
  @ApiOperation({
    summary: 'Check if reservation is flagged as high risk',
    description:
      'Returns the high risk status of a reservation. High risk reservations cannot have check-in requirements manually overridden.',
  })
  @ApiParam({
    name: 'reservationId',
    description: 'Reservation ID',
    example: 'RU123456',
  })
  @ApiResponse({
    status: 200,
    description: 'High risk status retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        isHighRisk: { type: 'boolean' },
        message: { type: 'string' },
        canOverride: { type: 'boolean' },
      },
    },
  })
  @ApiResponse({ status: 404, description: 'Reservation not found' })
  async getHighRiskStatus(@Param('reservationId') reservationId: string) {
    return this.service.checkHighRiskStatus(reservationId);
  }

  @Patch(':reservationId/high-risk')
  @ApiOperation({
    summary: 'Update high risk flag for a reservation',
    description:
      'Flag or unflag a reservation as high risk. High risk reservations cannot have check-in requirements manually overridden. Can be set manually or by AI.',
  })
  @ApiParam({
    name: 'reservationId',
    description: 'Reservation ID',
    example: 'RU123456',
  })
  @ApiResponse({
    status: 200,
    description: 'High risk flag updated successfully',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        message: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 404, description: 'Reservation not found' })
  async updateHighRiskFlag(
    @Param('reservationId') reservationId: string,
    @Body() dto: any,
  ) {
    const { highRisk, reason } = dto;
    return this.service.updateHighRiskFlag(reservationId, highRisk, reason);
  }

  @Post(':reservationId/validate-override')
  @ApiOperation({
    summary: 'Validate if requirement override is allowed',
    description:
      'Check if manual override of check-in requirements is allowed for this reservation. Throws 403 if reservation is high risk.',
  })
  @ApiParam({
    name: 'reservationId',
    description: 'Reservation ID',
    example: 'RU123456',
  })
  @ApiResponse({
    status: 200,
    description: 'Override is allowed',
    schema: {
      type: 'object',
      properties: {
        success: { type: 'boolean' },
        message: { type: 'string' },
      },
    },
  })
  @ApiResponse({
    status: 403,
    description: 'Override not allowed - reservation is high risk',
    schema: {
      type: 'object',
      properties: {
        message: { type: 'string' },
        reservationId: { type: 'string' },
        highRisk: { type: 'boolean' },
        canOverride: { type: 'boolean' },
      },
    },
  })
  @ApiResponse({ status: 404, description: 'Reservation not found' })
  async validateOverride(@Param('reservationId') reservationId: string) {
    await this.service.validateRequirementOverride(reservationId);
    return {
      success: true,
      message: 'Override is allowed for this reservation',
    };
  }
}
