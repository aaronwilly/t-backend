// calendar.controller.ts
import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Headers,
  UnauthorizedException,
  HttpStatus,
  Query,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiHeader,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { CalendarService } from './calendar.service';
import { CreateCalendarDto } from './dto/create-calendar.dto';
import { UpdateCalendarDto } from './dto/update-calendar.dto';
import {
  UpdateCalendarFieldsDto,
  BatchUpdateCalendarFieldsDto,
  CalendarUpdateResponseDto,
} from './dto/update-calendar-fields.dto';
import { QueryCalendarDto } from './dto/query-calendar.dto';
import { keys } from 'src/configs/keys';

@ApiTags('Calendar')
@Controller('calendar')
export class CalendarController {
  constructor(private readonly calendarService: CalendarService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new calendar entry' })
  @ApiHeader({
    name: 'x-auth-key',
    required: true,
    description: 'Authentication key for accessing calendar data',
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Calendar entry created successfully',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Invalid authentication key',
  })
  create(
    @Body() createCalendarDto: CreateCalendarDto,
    @Headers('x-auth-key') authKey: string,
  ) {
    // Authentication check
    if (authKey !== keys.guestyFetchTokenKey) {
      throw new UnauthorizedException('Invalid authentication key');
    }

    return this.calendarService.create(createCalendarDto);
  }

  @Get()
  @ApiOperation({ summary: 'Get all calendar entries' })
  @ApiHeader({
    name: 'x-auth-key',
    required: true,
    description: 'Authentication key for accessing calendar data',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Returns all calendar entries',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Invalid authentication key',
  })
  @ApiQuery({ type: QueryCalendarDto })
  findAll(
    @Query() query: QueryCalendarDto,
    @Headers('x-auth-key') authKey: string,
  ) {
    // Authentication check
    if (authKey !== keys.guestyFetchTokenKey) {
      throw new UnauthorizedException('Invalid authentication key');
    }

    return this.calendarService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a specific calendar entry' })
  @ApiHeader({
    name: 'x-auth-key',
    required: true,
    description: 'Authentication key for accessing calendar data',
  })
  @ApiParam({ name: 'id', description: 'Calendar entry ID' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Returns the calendar entry',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Calendar entry not found',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Invalid authentication key',
  })
  findOne(@Param('id') id: string, @Headers('x-auth-key') authKey: string) {
    // Authentication check
    if (authKey !== keys.guestyFetchTokenKey) {
      throw new UnauthorizedException('Invalid authentication key');
    }

    return this.calendarService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a calendar entry' })
  @ApiHeader({
    name: 'x-auth-key',
    required: true,
    description: 'Authentication key for accessing calendar data',
  })
  @ApiParam({ name: 'id', description: 'Calendar entry ID' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Calendar entry updated successfully',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Invalid authentication key',
  })
  update(
    @Param('id') id: string,
    @Body() updateCalendarDto: UpdateCalendarDto,
    @Headers('x-auth-key') authKey: string,
  ) {
    // Authentication check
    if (authKey !== keys.guestyFetchTokenKey) {
      throw new UnauthorizedException('Invalid authentication key');
    }

    return this.calendarService.update(id, updateCalendarDto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a calendar entry' })
  @ApiHeader({
    name: 'x-auth-key',
    required: true,
    description: 'Authentication key for accessing calendar data',
  })
  @ApiParam({ name: 'id', description: 'Calendar entry ID' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Calendar entry deleted successfully',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Invalid authentication key',
  })
  remove(@Param('id') id: string, @Headers('x-auth-key') authKey: string) {
    // Authentication check
    if (authKey !== keys.guestyFetchTokenKey) {
      throw new UnauthorizedException('Invalid authentication key');
    }

    return this.calendarService.remove(id);
  }

  // Route for updating calendar fields
  @Patch('fields/update')
  @ApiOperation({
    summary: 'Update calendar fields (minStay, capacity, etc)',
    description:
      'Updates specific fields for a calendar entry. Requires x-auth-key header.',
  })
  @ApiHeader({
    name: 'x-auth-key',
    required: true,
    description: 'Authentication key for accessing calendar data',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Calendar fields updated successfully',
    type: CalendarUpdateResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid request data',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Invalid authentication key',
  })
  async updateCalendarFields(
    @Body() updateFieldsDto: UpdateCalendarFieldsDto,
    @Headers('x-auth-key') authKey: string,
  ): Promise<CalendarUpdateResponseDto> {
    // Authentication check
    if (authKey !== keys.guestyFetchTokenKey) {
      throw new UnauthorizedException('Invalid authentication key');
    }

    return this.calendarService.updateFields(updateFieldsDto);
  }

  // Batch update route
  @Post('fields/batch-update')
  @ApiOperation({
    summary: 'Batch update calendar fields',
    description:
      'Updates multiple calendar entries in a single request. Requires x-auth-key header.',
  })
  @ApiHeader({
    name: 'x-auth-key',
    required: true,
    description: 'Authentication key for accessing calendar data',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Calendar fields updated successfully',
    type: CalendarUpdateResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid request data',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Invalid authentication key',
  })
  async batchUpdateCalendarFields(
    @Body() batchUpdateDto: BatchUpdateCalendarFieldsDto,
    @Headers('x-auth-key') authKey: string,
  ): Promise<CalendarUpdateResponseDto> {
    // Authentication check
    if (authKey !== keys.guestyFetchTokenKey) {
      throw new UnauthorizedException('Invalid authentication key');
    }

    return this.calendarService.batchUpdateFields(batchUpdateDto);
  }

  // Get calendar by listing and date range
  @Get('listing/:externalListingId')
  @ApiOperation({
    summary: 'Get calendar entries for a listing',
    description:
      'Retrieves calendar entries for a specific listing within a date range.',
  })
  @ApiHeader({
    name: 'x-auth-key',
    required: true,
    description: 'Authentication key for accessing calendar data',
  })
  @ApiParam({
    name: 'externalListingId',
    description: 'External listing ID',
  })
  @ApiQuery({
    name: 'startDate',
    required: false,
    description: 'Start date (YYYY-MM-DD)',
  })
  @ApiQuery({
    name: 'endDate',
    required: false,
    description: 'End date (YYYY-MM-DD)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Returns calendar entries for the listing',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Invalid authentication key',
  })
  async getCalendarByListing(
    @Param('externalListingId') externalListingId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Headers('x-auth-key') authKey?: string,
  ) {
    // Authentication check
    if (authKey !== keys.guestyFetchTokenKey) {
      throw new UnauthorizedException('Invalid authentication key');
    }

    return this.calendarService.getByListingAndDateRange(
      externalListingId,
      startDate,
      endDate,
    );
  }

  @Get('verify/:externalListingId')
  @ApiOperation({
    summary: 'Verify calendar against Rentals United',
    description:
      'Compares local calendar data with Rentals United calendar for a specific listing to identify discrepancies.',
  })
  @ApiParam({
    name: 'externalListingId',
    description: 'External listing ID to verify',
  })
  @ApiQuery({
    name: 'startDate',
    required: false,
    description: 'Start date for verification (YYYY-MM-DD). Defaults to today.',
  })
  @ApiQuery({
    name: 'slackNotification',
    required: false,
    type: Boolean,
    description: 'Send Slack notifications for mismatches (default: true)',
  })
  @ApiQuery({
    name: 'endDate',
    required: false,
    description:
      'End date for verification (YYYY-MM-DD). Defaults to 365 days from start date.',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Invalid authentication key',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Listing not found',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid date range',
  })
  // removed verify calendar for dev environment
  async verifyCalendar(
    @Param('externalListingId') externalListingId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('slackNotification') slackNotification: string = 'true', // Default true
  ) {
    return this.calendarService.verifyCalendar(
      externalListingId,
      startDate,
      endDate,
      false,
      slackNotification === 'true',
    );
  }

  @Get('sync/:externalListingId')
  @ApiOperation({
    summary: 'Sync calendar against Rentals United',
    description:
      'Compares local calendar data with Rentals United calendar for a specific listing to identify discrepancies.',
  })
  @ApiHeader({
    name: 'x-auth-key',
    required: true,
    description: 'Authentication key for accessing calendar data',
  })
  @ApiParam({
    name: 'externalListingId',
    description: 'External listing ID to sync',
  })
  @ApiQuery({
    name: 'startDate',
    required: false,
    description: 'Start date for verification (YYYY-MM-DD). Defaults to today.',
  })
  @ApiQuery({
    name: 'endDate',
    required: false,
    description:
      'End date for verification (YYYY-MM-DD). Defaults to 365 days from start date.',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Invalid authentication key',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Listing not found',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid date range',
  })
  async syncCalendar(
    @Param('externalListingId') externalListingId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Headers('x-auth-key') authKey?: string,
  ) {
    // Authentication check
    if (authKey !== keys.guestyFetchTokenKey) {
      throw new UnauthorizedException('Invalid authentication key');
    }
    return this.calendarService.syncCalendar({
      externalListingId: externalListingId,
      startDate: startDate,
      endDate: endDate,
    });
  }
}
