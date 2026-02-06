import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags, ApiResponse, ApiQuery } from '@nestjs/swagger';
import { ZendeskReservationAddonsService } from './zendesk-reservation-addons.service';
import {
  ListReservationAddonsQueryDto,
  ListReservationAddonsResponseDto,
} from './dto/reservation-addons.dto';
import { JwtSimplifiedGuard } from 'src/reservation-history/auth/jwt-simplified.guard';

// Single controller for all add-ons functionality
// Static routes must come BEFORE dynamic routes to avoid route collision
@ApiTags('reservation-addons')
@UseGuards(JwtSimplifiedGuard)
@Controller('zendesk-reservations-addons')
export class ZendeskReservationAddonsController {
  constructor(
    private readonly addonsService: ZendeskReservationAddonsService,
  ) {}

  // Static routes - MUST come before any dynamic routes like /:reservationId

  // Global add-ons catalog
  @Get('addons')
  @ApiOperation({ summary: 'List addons (catalog)' })
  listAddons(
    @Query('search') search?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.addonsService.listAddons({
      search,
      page: Number(page),
      limit: Number(limit),
    });
  }

  @Post('addons')
  @ApiOperation({ summary: 'Create addon (catalog)' })
  createAddon(
    @Body()
    body: {
      name: string;
      price_per_day?: number;
      price_flat?: number;
      price_increase?: number;
    },
  ) {
    return this.addonsService.createAddon(body);
  }

  @Put('addons/:id')
  @ApiOperation({ summary: 'Update addon (catalog)' })
  updateAddon(
    @Param('id') id: string,
    @Body()
    body: {
      name?: string;
      price_per_day?: number;
      price_flat?: number;
      price_increase?: number;
    },
  ) {
    return this.addonsService.updateAddon(Number(id), body);
  }

  @Delete('addons/:id')
  @ApiOperation({ summary: 'Delete addon (catalog). Fails if in use.' })
  deleteAddon(@Param('id') id: string) {
    return this.addonsService.deleteAddon(Number(id));
  }

  // Reservation add-ons dashboard/listing
  @Get('reservation-addons')
  @ApiOperation({
    summary: 'List reservation add-on assignments with comprehensive filters',
    description: `
      Retrieve all reservation add-ons with advanced filtering capabilities:
      
      **Payment Status Filters:**
      - fully_paid: Balance is zero
      - not_fully_paid: Has positive or negative balance
      - positive_balance: Owes money (cost > charged)
      - negative_balance: Overpaid (charged > cost)
      
      **Sorting Options:**
      - due_date: Sort by addon due date
      - created_date: Sort by when addon was added to reservation
      - cost: Sort by total cost
      - owed: Sort by amount owed
      - guest_name: Sort by guest name
      
      **Additional Filters:**
      - Date ranges for check-in, check-out, and due dates
      - Property filter (internal name)
      - Guest name search
      - General search across multiple fields
      
      **Response includes:**
      - Paginated list of add-ons with guest and reservation details
      - Summary totals (total cost, charged, owed across all filtered results)
    `,
  })
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved reservation add-ons',
    type: ListReservationAddonsResponseDto,
  })
  @ApiQuery({
    name: 'search',
    required: false,
    type: String,
    description:
      'Search by reservation ID, addon name, service details, or guest name',
  })
  @ApiQuery({
    name: 'payment_status',
    required: false,
    enum: [
      'all',
      'fully_paid',
      'not_fully_paid',
      'positive_balance',
      'negative_balance',
    ],
    description: 'Filter by payment status',
  })
  @ApiQuery({
    name: 'property',
    required: false,
    type: String,
    description: 'Filter by property internal name',
  })
  @ApiQuery({
    name: 'guest_name',
    required: false,
    type: String,
    description: 'Filter by guest name',
  })
  @ApiQuery({
    name: 'date_from_start',
    required: false,
    type: String,
    description: 'Filter by check-in date start (YYYY-MM-DD)',
  })
  @ApiQuery({
    name: 'date_from_end',
    required: false,
    type: String,
    description: 'Filter by check-in date end (YYYY-MM-DD)',
  })
  @ApiQuery({
    name: 'date_to_start',
    required: false,
    type: String,
    description: 'Filter by check-out date start (YYYY-MM-DD)',
  })
  @ApiQuery({
    name: 'date_to_end',
    required: false,
    type: String,
    description: 'Filter by check-out date end (YYYY-MM-DD)',
  })
  @ApiQuery({
    name: 'due_date_start',
    required: false,
    type: String,
    description: 'Filter by due date start (YYYY-MM-DD)',
  })
  @ApiQuery({
    name: 'due_date_end',
    required: false,
    type: String,
    description: 'Filter by due date end (YYYY-MM-DD)',
  })
  @ApiQuery({
    name: 'sort_by',
    required: false,
    enum: ['due_date', 'created_date', 'cost', 'owed', 'guest_name'],
    description: 'Sort by field',
  })
  @ApiQuery({
    name: 'sort_order',
    required: false,
    enum: ['ASC', 'DESC'],
    description: 'Sort order',
  })
  @ApiQuery({
    name: 'page',
    required: false,
    type: Number,
    description: 'Page number',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Items per page',
  })
  listAssignments(@Query() query: ListReservationAddonsQueryDto) {
    return this.addonsService.listAssignments({
      search: query.search,
      payment_status: query.payment_status || 'all',
      property: query.property,
      guest_name: query.guest_name,
      date_from_start: query.date_from_start,
      date_from_end: query.date_from_end,
      date_to_start: query.date_to_start,
      date_to_end: query.date_to_end,
      due_date_start: query.due_date_start,
      due_date_end: query.due_date_end,
      sort_by: query.sort_by,
      sort_order: query.sort_order || 'DESC',
      page: Number(query.page) || 1,
      limit: Number(query.limit) || 20,
    });
  }

  // Dropdown options
  @Get('options/reservations')
  @ApiOperation({
    summary: 'Reservation dropdown options (id, guest name, check-in/out)',
  })
  reservationOptions(@Query('q') q?: string, @Query('limit') limit?: number) {
    return this.addonsService.reservationOptions(q, Number(limit));
  }

  @Get('options/addons')
  @ApiOperation({ summary: 'Add-on dropdown options' })
  addonOptions(@Query('q') q?: string) {
    return this.addonsService.addonOptions(q);
  }

  // Per-reservation add-on operations (dynamic routes AFTER static ones)
  @Get(':reservationId/addons')
  @ApiOperation({ summary: 'List reservation add-ons with totals' })
  listReservationAddons(@Param('reservationId') reservationId: string) {
    return this.addonsService.listReservationAddons(reservationId);
  }

  @Post(':reservationId/addons')
  @ApiOperation({ summary: 'Assign addon to reservation' })
  addReservationAddon(
    @Param('reservationId') reservationId: string,
    @Body()
    body: {
      addon_id: number;
      cost?: number;
      charged?: number;
      owed?: number;
      due_date?: string;
      service_details?: string;
      reservation_id: string;
    },
    @Req() req: any,
  ) {
    const userEmail = req.user?.email || 'system';
    return this.addonsService.addReservationAddon(
      reservationId,
      body,
      userEmail,
    );
  }

  @Put(':reservationId/addons/:id')
  @ApiOperation({
    summary: 'Update reservation add-on (cost/charged/owed/due_date/details)',
  })
  updateReservationAddon(
    @Param('reservationId') reservationId: string,
    @Param('id') id: string,
    @Body()
    body: {
      cost?: number;
      charged?: number;
      owed?: number;
      due_date?: string;
      service_details?: string;
      reservation_id: string;
    },
    @Req() req: any,
  ) {
    const userEmail = req.user?.email || 'system';
    return this.addonsService.updateReservationAddon(
      reservationId,
      Number(id),
      body,
      userEmail,
    );
  }

  @Delete(':reservationId/addons/:id')
  @ApiOperation({ summary: 'Delete reservation add-on' })
  deleteReservationAddon(
    @Param('reservationId') reservationId: string,
    @Param('id') id: string,
    @Req() req: any,
  ) {
    const userEmail = req.user?.email || 'system';
    return this.addonsService.deleteReservationAddon(
      reservationId,
      Number(id),
      userEmail,
    );
  }

  @Post(':reservationId/addons/:id/mark-paid')
  @ApiOperation({
    summary:
      'Mark a reservation add-on as fully paid (charged = cost, owed = 0)',
  })
  markReservationAddonPaid(
    @Param('reservationId') reservationId: string,
    @Param('id') id: string,
  ) {
    return this.addonsService.markReservationAddonPaid(
      reservationId,
      Number(id),
    );
  }

  @Get('logs/addon-changes')
  @ApiOperation({
    summary: 'Get change logs for addon assignments and updates',
    description:
      'Retrieve logs of who assigned, updated, or deleted addons from reservations',
  })
  @ApiQuery({
    name: 'reservation_id',
    required: false,
    type: String,
    description: 'Filter by reservation ID',
  })
  @ApiQuery({
    name: 'changed_by',
    required: false,
    type: String,
    description: 'Filter by user email who made the change',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Number of records to return (default: 50)',
  })
  @ApiQuery({
    name: 'page',
    required: false,
    type: Number,
    description: 'Page number (default: 1)',
  })
  getAddonChangeLogs(
    @Query('reservation_id') reservationId?: string,
    @Query('changed_by') changedBy?: string,
    @Query('limit') limit?: number,
    @Query('page') page?: number,
  ) {
    return this.addonsService.getAddonChangeLogs({
      reservationId,
      changedBy,
      limit: Number(limit) || 50,
      page: Number(page) || 1,
    });
  }

  @Get(':reservationId/addons/logs')
  @ApiOperation({
    summary: "Get change logs for a specific reservation's addons",
    description: 'Retrieve all addon changes for a specific reservation',
  })
  getReservationAddonLogs(@Param('reservationId') reservationId: string) {
    return this.addonsService.getAddonChangeLogs({
      reservationId,
      limit: 1000,
      page: 1,
    });
  }
}
