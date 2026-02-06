import {
  Controller,
  Get,
  HttpStatus,
  Request,
  UseGuards,
  Query,
  Post,
  Body,
  Param,
  Headers,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { PmsService } from './pms.service';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import {
  ApiBearerAuth,
  ApiResponse,
  ApiTags,
  ApiOperation,
  ApiHeader,
  ApiQuery,
  ApiParam,
} from '@nestjs/swagger';
import {
  FindListingsDtoResponse,
  ListingDto,
} from './dto/listings-response.dto';
import { FindListingsDto, UpdateListingDto } from './dto/find-listings.dto';
import { TogglePriceSyncDto } from './dto/toggle-price-sync.dto';
import {
  FindReservationsDto,
  ReservationResponseDto,
  UpdateReservationDto,
} from './dto/find-reservations.dto';
import { ToggleScrapeEnableDto } from './dto/toggle-scrape-enable.dto';
import { Reservation } from './schemas/reservation.schema';
import { keys } from 'src/configs/keys';
import {
  BatchLosResponseDto,
  CreateLosRecordsDto,
  LosResponseDto,
} from './dto/los-records.dto';
import {
  GetLogsResponseDto,
  GetLogFiltersResponseDto,
} from './dto/get-logs.dto';
import { RentalsUnitedService } from './connectorServices/rentalsUnited.service';
import {
  TokenEmail,
  tokenEmail as JwtTokenEmail,
} from 'src/decorators/tokenEmail.decorator';
import { UsersService } from 'src/users/users.service';
import { UserDocument } from 'src/users/schemas/user.schema';
import { Role } from 'src/auth/enums/role.enum';
import { HyatusService } from './connectorServices/hyatus.service';
import { GptGuestEmail } from 'src/decorators/gptGuestEmail.decorator';
import { FetchListingAvailabilityService } from './fetchAvailability.service';
import { CheckAvailabilityResponseDto } from './dto/availability-check.dto';

@ApiTags('PMS')
@Controller('pms')
export class PmsController {
  constructor(
    private readonly pmsService: PmsService,
    private readonly rentalsUnitedService: RentalsUnitedService,
    private readonly hyatusService: HyatusService,
    private readonly usersService: UsersService,
    private readonly fetchAvailabilityService: FetchListingAvailabilityService,
  ) {}

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'PMS listings with pagination',
    type: FindListingsDtoResponse,
  })
  @Get('listings')
  findListings(
    @Query() query: FindListingsDto,
    @GptGuestEmail() email: string,
  ) {
    return this.pmsService.findListings(email, query);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'All PMS listings without pagination',
    type: [ListingDto],
  })
  @Get('listings/all')
  findAllListings(
    @Request() req,
    @Query() query: Omit<FindListingsDto, 'page' | 'limit'>,
  ) {
    return this.pmsService.findAllListings(req.user.email, query);
  }

  @UseGuards(JwtAuthGuard)
  @Post('listings/toggle-scrape-enable')
  @ApiOperation({
    summary: 'Toggle scrape enable for a listing',
    description: 'Toggles the isScrapeEnable flag for a specific listing',
  })
  @ApiResponse({
    status: 200,
    description: 'Successfully toggled scrape enable',
  })
  @ApiResponse({
    status: 404,
    description: 'Listing not found or no active PMS',
  })
  async toggleScrapeEnable(
    @Request() req,
    @Body() toggleScrapeEnableDto: ToggleScrapeEnableDto,
  ) {
    return this.pmsService.toggleScrapeEnable(
      req.user.email,
      toggleScrapeEnableDto.listingId,
    );
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Update a listing',
    description: 'Updates a listing with the provided data',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Listing updated successfully',
    type: ListingDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Listing not found or no active PMS',
  })
  @Post('listings/:id')
  async updateListing(
    @Request() req,
    @Param('id') listingId: string,
    @Body() updateListingDto: UpdateListingDto,
  ) {
    return this.pmsService.updateListing(
      req.user.email,
      listingId,
      updateListingDto,
    );
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Update a reservation',
    description: 'Update a reservation with the provided data',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Reservation updated successfully',
    type: ReservationResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Reservation not found or no active PMS',
  })
  @Post('reservations/:id')
  async updateReservation(
    @Request() req,
    @Param('id') reservationId: string,
    @Body() updateReservationDto: UpdateReservationDto,
  ) {
    return this.pmsService.updateReservation(
      req.user.email,
      reservationId,
      updateReservationDto,
    );
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Get a reservation',
    description: 'Get a reservation by its ID',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Reservation found',
    type: Reservation,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Reservation not found',
  })
  @Get('reservations/:id')
  async singleReservation(@Request() req, @Param('id') reservationId: string) {
    return this.pmsService.findSingleReservation(req.user.email, reservationId);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'PMS single listing',
    type: ListingDto,
  })
  @Get('listings/:id')
  singleListing(
    @Param('id')
    listingId: string,
    @Request() req,
  ) {
    return this.pmsService.findSingleListing(req.user.email, listingId);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'PMS reservations with pagination',
    type: ReservationResponseDto,
  })
  @Get('reservations')
  findReservations(@Request() req, @Query() query: FindReservationsDto) {
    return this.pmsService.findReservations(req.user.email, query);
  }

  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Price sync webhook',
  })
  @Post('price-sync/webhook')
  priceSyncWebhook(@Request() req): string {
    return req;
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Toggle price sync',
  })
  @Post('price-sync/toggle')
  togglePriceSync(
    @Request() req,
    @Body() togglePriceSyncDto: TogglePriceSyncDto,
  ) {
    return this.pmsService.togglePriceSync(
      req.user.email,
      togglePriceSyncDto.listingId,
    );
  }

  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Hostaway reservation webhook',
  })
  @Post('webhook/hostaway')
  async hostawayReservationWebhook(@Body() body: any) {
    return await this.pmsService.hostawayReservationWebhook(body);
  }

  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Guesty reservation webhook',
  })
  @Post('webhook/guesty')
  async guestyReservationWebhook(@Body() body: any) {
    return await this.pmsService.guestyReservationWebhook(body);
  }

  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Hyatus reservation webhook',
  })
  @Post('webhook/hyatus')
  async hyatusReservationWebhook(@Body() body: any) {
    return await this.pmsService.hyatusReservationWebhook(body);
  }

  @ApiOperation({
    summary: 'Get listings calendar',
    description: 'Retrieves calendar availability for specified listings',
  })
  @ApiHeader({
    name: 'x-auth-key',
    required: true,
    description: 'Authentication key for accessing calendar data',
  })
  @ApiQuery({
    name: 'listingIds',
    required: true,
    isArray: true,
    type: String,
    description: 'Array of listing IDs to fetch calendar data for',
  })
  @ApiQuery({
    name: 'months',
    required: false,
    type: Number,
    description: 'Number of months to fetch calendar data for (default: 3)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Calendar data for the requested listings',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Invalid authentication key',
  })
  @Get('/calender')
  async getListingsCalendar(
    @Headers('x-auth-key') authKey: string,
    @Query('listingIds') listingIds: string[],
    @Query('months') months?: number,
  ) {
    if (!authKey || authKey !== keys.guestyFetchTokenKey) {
      throw new UnauthorizedException('Invalid authentication key');
    }

    // Make sure listingIds is always treated as an array
    const normalizedListingIds = Array.isArray(listingIds)
      ? listingIds
      : listingIds
        ? [listingIds]
        : [];

    const monthsToFetch = months ? parseInt(months.toString(), 10) : 3;

    return this.pmsService.getListingsCalendar(
      '',
      normalizedListingIds,
      monthsToFetch,
    );
  }

  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Create LOS records in Hostaway',
    description:
      'Creates Length of Stay pricing records in Hostaway from fspPricingMelted data. Supports single listing or multiple listings in sequence.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'LOS records created successfully',
    type: BatchLosResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.ACCEPTED,
    description: 'Processing started (async mode)',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Failed to create LOS records',
  })
  @ApiHeader({
    name: 'x-auth-key',
    required: false,
    description: 'Authentication key for accessing calendar data',
  })
  @Post('los-records')
  async createLosRecords(
    @TokenEmail() userData: JwtTokenEmail,
    @Body() createLosRecordsDto: CreateLosRecordsDto,
    @Headers('x-auth-key') authKey?: string,
  ): Promise<
    BatchLosResponseDto | LosResponseDto | { status: string; message: string }
  > {
    // Authentication check
    if (!userData?.sub && authKey !== keys.guestyFetchTokenKey) {
      throw new UnauthorizedException('Invalid authentication key');
    }

    // Validate that either listingId or listingIds is provided
    if (
      !createLosRecordsDto.listingId &&
      (!createLosRecordsDto.listingIds ||
        createLosRecordsDto.listingIds.length === 0)
    ) {
      throw new BadRequestException(
        'Either listingId or listingIds must be provided',
      );
    }

    // If both are provided, throw error
    if (createLosRecordsDto.listingId && createLosRecordsDto.listingIds) {
      throw new BadRequestException(
        'Please provide either listingId or listingIds, not both',
      );
    }

    // Handle async request
    if (createLosRecordsDto.async) {
      const listingCount = createLosRecordsDto.listingIds
        ? createLosRecordsDto.listingIds.length
        : 1;

      // Start background job
      this.backgroundProcessing(userData, createLosRecordsDto).catch((error) =>
        console.error('Background processing failed:', error),
      );

      return {
        status: 'accepted',
        message: `Processing started for ${listingCount} listing(s) in background`,
      };
    }

    // Synchronous processing
    return createLosRecordsDto.listingId
      ? this.processSingleListing(userData, createLosRecordsDto)
      : this.processMultipleListings(userData, createLosRecordsDto);
  }

  private async backgroundProcessing(
    userData: JwtTokenEmail,
    dto: CreateLosRecordsDto,
  ): Promise<void> {
    try {
      if (dto.listingId) {
        await this.processSingleListing(userData, dto);
        console.log(`Completed background LOS for listing: ${dto.listingId}`);
      } else if (dto.listingIds) {
        await this.processMultipleListings(userData, dto);
        console.log(
          `Completed background LOS for ${dto.listingIds.length} listings`,
        );
      }
    } catch (error) {
      console.error('Background processing error:', error);
      throw error;
    }
  }

  private async processSingleListing(
    userData: JwtTokenEmail,
    dto: CreateLosRecordsDto,
  ): Promise<LosResponseDto> {
    let owner: UserDocument;

    if (!userData?.sub || userData?.role === Role.Admin) {
      owner = await this.usersService.findUserByListingId({
        listingId: dto.listingId,
      });
    }

    return this.pmsService.createLosRecords({
      email: owner?.email || userData?.sub,
      createLosRecordsDto: dto,
    });
  }

  private async processMultipleListings(
    userData: JwtTokenEmail,
    dto: CreateLosRecordsDto,
  ): Promise<BatchLosResponseDto> {
    const results: Array<{
      listingId: string;
      success: boolean;
      data?: any;
      error?: string;
    }> = [];

    for (const listingId of dto.listingIds) {
      try {
        const result = await this.processSingleListing(userData, {
          ...dto,
          listingId,
          listingIds: undefined,
        });

        results.push({
          listingId,
          success: true,
          data: result,
        });
      } catch (error) {
        results.push({
          listingId,
          success: false,
          error: error.message || 'Unknown error',
        });
      }
    }

    const successCount = results.filter((r) => r.success).length;
    const failureCount = results.filter((r) => !r.success).length;

    return {
      results,
      totalProcessed: results.length,
      successCount,
      failureCount,
    };
  }

  @ApiTags('PMS')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Get logs for a listing',
    description:
      "Retrieves logs for a specific listing based on the authenticated user's email and listing ID. Logs are returned in descending chronological order.",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Logs retrieved successfully',
    type: GetLogsResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - Invalid or missing authentication token',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Listing not found or user has no access to specified listing',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid request parameters',
  })
  @ApiQuery({
    name: 'externalListingId',
    required: false,
    description: 'Listing ID',
    type: String,
  })
  @ApiQuery({
    name: 'reservationId',
    required: false,
    description: 'Reservation ID',
    type: String,
  })
  @ApiQuery({
    name: 'type',
    required: false,
    description: 'Log type filter',
    type: String,
  })
  @ApiQuery({
    name: 'logTypes',
    required: false,
    description: 'Log types filter (comma-separated)',
    type: String,
  })
  @Get('logs')
  async getLogs(
    @Request() req,
    @Query()
    query: {
      page?: number;
      pageSize?: number;
      logTypes?: string;
      externalListingId?: string;
      reservationId?: string;
      type?: string;
    },
  ) {
    return this.pmsService.getLogs({
      externalListingId: query.externalListingId,
      reservationId: query.reservationId,
      type: query.type,
      page: query.page ? Number(query.page) : 1,
      logTypes: query.logTypes,
      pageSize: query.pageSize ? Number(query.pageSize) : 10,
    });
  }

  @ApiTags('PMS')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Get unique filter values for logs',
    description:
      'Retrieves unique values for listing IDs, reservation IDs, and log types to populate filter dropdowns.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Unique filter values retrieved successfully',
    type: GetLogFiltersResponseDto,
  })
  @Get('logs/filters')
  async getLogFilters() {
    return this.pmsService.getLogFilters();
  }

  @Get('pricing/:listingId')
  async getPricingData(
    @Param('listingId') listingId: string,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
  ) {
    // Move this to pms service first
    return this.pmsService.getPricingData(listingId, startDate, endDate);
  }

  @ApiTags('PMS')
  @ApiParam({
    name: 'listingId',
    required: true,
    type: String,
    description: 'Listing ID',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Last price sync info',
    schema: {
      properties: {
        lastPriceModifiedAt: { type: 'string' },
        lastPriceSyncedAt: { type: 'string' },
      },
    },
  })
  @Get('last-modified/:listingId')
  async getLastModified(@Param('listingId') listingId: string) {
    return this.pmsService.getLastModified(listingId);
  }

  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Reconcile reservations between Hyatus and MongoDB',
    description:
      'Compares active future reservations in Hyatus and MongoDB systems',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Reconciliation report generated successfully',
    schema: {
      example: {
        comparedCount: 150,
        discrepancies: [
          {
            reservationId: '12345',
            mismatches: ['status: active vs cancelled'],
            hyatusData: {
              /* ... */
            },
            mongoData: {
              /* ... */
            },
          },
        ],
        missingInMongo: ['67890'],
        missingInHyatus: ['54321'],
      },
    },
  })
  @Get('reconcile-reservations')
  async reconcileReservations(@Request() req) {
    return this.hyatusService.reconcileReservations({
      userId: req.query.user,
    });
  }

  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Update calendar data for a listing',
    description:
      'Updates calendar data for a specific listing including reservations and availability',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Calendar data updated successfully',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid listing ID or parameters',
  })
  @Post('update-calendar/:listingId')
  async updateCalendarData(
    @Param('listingId') listingId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return await this.hyatusService.updateCalendarData({
      listingId,
      startDate,
      endDate,
    });
  }

  @ApiOperation({
    summary: 'Check property availability for date range',
    description:
      'Returns detailed availability information including min stay, available units, and pricing per night. Excludes blocked dates.',
  })
  @ApiQuery({
    name: 'propertyId',
    description: 'Property ID from Rentals United',
    example: '3482048',
  })
  @ApiQuery({
    name: 'dateFrom',
    description: 'Start date in YYYY-MM-DD format',
    example: '2025-11-01',
  })
  @ApiQuery({
    name: 'dateTo',
    description: 'End date in YYYY-MM-DD format',
    example: '2025-11-05',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Availability data retrieved successfully',
    type: CheckAvailabilityResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid property ID or date parameters',
  })
  @Get('availability/check')
  async checkAvailability(
    @Query('propertyId') propertyId: string,
    @Query('dateFrom') dateFrom: string,
    @Query('dateTo') dateTo: string,
  ): Promise<CheckAvailabilityResponseDto> {
    return await this.fetchAvailabilityService.checkPropertyAvailability(
      propertyId,
      dateFrom,
      dateTo,
    );
  }
}
