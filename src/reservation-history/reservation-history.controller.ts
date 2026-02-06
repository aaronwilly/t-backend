import {
  Controller,
  Get,
  Query,
  UseGuards,
  Req,
  NotFoundException,
} from '@nestjs/common';
import { ReservationHistoryService } from './reservation-history.service';
import { NightlyRatesService } from './nightly-rates.service';
import { StayRatesService } from './stay-rates.service';
import {
  PerformanceHistoryService,
  ProcessedResult,
} from './performance-history.service';
import { DailyRatesService } from './daily-rates.service';
import { ApikeyService } from 'src/apikey/apikey.service';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Listing } from 'src/pms/schemas/listing.schema';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { JwtSimplifiedGuard } from './auth/jwt-simplified.guard';

@ApiTags('Reservation History')
@ApiBearerAuth()
@Controller('reservation')
export class ReservationHistoryController {
  constructor(
    private readonly reservationHistoryService: ReservationHistoryService,
    private readonly nightlyRatesService: NightlyRatesService,
    private readonly stayRatesService: StayRatesService,
    private readonly performanceHistoryService: PerformanceHistoryService,
    private readonly dailyRatesService: DailyRatesService,
    private readonly apikeyService: ApikeyService,
    @InjectModel(Listing.name, 'listings') private listingModel: Model<Listing>,
  ) {}

  @UseGuards(JwtSimplifiedGuard)
  @Get()
  findAll(@Req() request) {
    const email = request.user.email;
    return this.reservationHistoryService.findAll();
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('nightly-rates')
  async getNightlyRates(
    @Req() request,
    @Query('multiunit_id') multiunitId?: string | string[],
    @Query('start_date') startDate?: string,
    @Query('end_date') endDate?: string,
    @Query('city') city?: string,
  ) {
    // Convert to array if it's a single value
    const multiunitIds = multiunitId
      ? Array.isArray(multiunitId)
        ? multiunitId
        : [multiunitId]
      : undefined;

    return this.nightlyRatesService.getNightlyRates(
      multiunitIds,
      startDate,
      endDate,
      city,
    );
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('nightly-rates/cities')
  async getNightlyRatesUniqueCities(@Req() request) {
    const email = request.user.email;
    const activePms = await this.apikeyService.activePms(email);
    if (!activePms || activePms.length === 0) {
      throw new NotFoundException('Please add or activate a PMS first');
    }
    return this.dailyRatesService.getUniqueCities(activePms, email);
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('multiunit-ids')
  async getUniqueMultiunitIds(@Req() request) {
    const email = request.user.email;
    const activePms = await this.apikeyService.activePms(email);
    if (!activePms || activePms.length === 0) {
      throw new NotFoundException('Please add or activate a PMS first');
    }
    return this.nightlyRatesService.getUniqueMultiunitIds(activePms);
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('vacancy-components')
  async getVacancyComponents(
    @Req() request,
    @Query('multiunit_id') multiunitId?: string | string[],
    @Query('start_date') startDate?: string,
    @Query('end_date') endDate?: string,
    @Query('city') city?: string,
  ) {
    const multiunitIds = multiunitId
      ? Array.isArray(multiunitId)
        ? multiunitId
        : [multiunitId]
      : undefined;

    return this.nightlyRatesService.getVacancyComponents(
      multiunitIds,
      startDate,
      endDate,
      city,
    );
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('get-vacancy-factors')
  async getVacancyFactors(
    @Req() request,
    @Query('multiunit_id') multiunitId?: string | string[],
    @Query('start_date') startDate?: string,
    @Query('end_date') endDate?: string,
  ) {
    const multiunitIds = multiunitId
      ? Array.isArray(multiunitId)
        ? multiunitId
        : [multiunitId]
      : undefined;

    return this.nightlyRatesService.getVacancyFactors(
      multiunitIds,
      startDate,
      endDate,
    );
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('stay-rates')
  async getStayRates(
    @Req() request,
    @Query('multiunit_id') multiunitId?: string | string[],
    @Query('start_date') startDate?: string,
    @Query('end_date') endDate?: string,
    @Query('min_los') minLos?: number,
    @Query('max_los') maxLos?: number,
    @Query('city') city?: string,
  ) {
    const multiunitIds = multiunitId
      ? Array.isArray(multiunitId)
        ? multiunitId
        : [multiunitId]
      : undefined;

    return this.stayRatesService.getStayRates(
      multiunitIds,
      startDate,
      endDate,
      minLos !== undefined ? Number(minLos) : undefined,
      maxLos !== undefined ? Number(maxLos) : undefined,
      city,
    );
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('stay-rates/cities')
  async getStayRatesUniqueCities(@Req() request) {
    const email = request.user.email;
    const activePms = await this.apikeyService.activePms(email);
    if (!activePms || activePms.length === 0) {
      throw new NotFoundException('Please add or activate a PMS first');
    }
    return this.dailyRatesService.getUniqueCities(activePms, email);
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('stay-rates/multiunit-ids')
  async getStayRatesUniqueMultiunitIds(@Req() request) {
    const email = request.user.email;
    const activePms = await this.apikeyService.activePms(email);
    if (!activePms || activePms.length === 0) {
      throw new NotFoundException('Please add or activate a PMS first');
    }
    return this.stayRatesService.getUniqueMultiunitIds(activePms);
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('stay-rates/global-min-max-pct')
  async getStayRatesGlobalMinMaxPct(
    @Query('multiunit_id') multiunitId?: string[],
    @Query('start_date') startDate?: string,
    @Query('end_date') endDate?: string,
  ) {
    return this.stayRatesService.getGlobalMinMaxPct(
      multiunitId,
      startDate,
      endDate,
    );
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('performance-history')
  async getPerformanceHistory(
    @Req() request,
    @Query('multiunit_id') multiunitId?: string | string[],
    @Query('start_date') startDate?: string,
    @Query('end_date') endDate?: string,
    @Query('city') city?: string,
  ): Promise<ProcessedResult[]> {
    // Convert to array if it's a single value
    const multiunitIds = multiunitId
      ? Array.isArray(multiunitId)
        ? multiunitId
        : [multiunitId]
      : undefined;

    return this.performanceHistoryService.getPerformanceHistory(
      multiunitIds,
      startDate,
      endDate,
      city,
    );
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('performance-history/cities')
  async getPerformanceHistoryUniqueCities(@Req() request) {
    const email = request.user.email;
    const activePms = await this.apikeyService.activePms(email);
    if (!activePms || activePms.length === 0) {
      throw new NotFoundException('Please add or activate a PMS first');
    }
    return this.dailyRatesService.getUniqueCities(activePms, email);
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('performance-history/multiunit-ids')
  async getPerformanceHistoryUniqueMultiunitIds(@Req() request) {
    const email = request.user.email;
    const activePms = await this.apikeyService.activePms(email);
    if (!activePms || activePms.length === 0) {
      throw new NotFoundException('Please add or activate a PMS first');
    }
    return this.performanceHistoryService.getUniqueMultiunitIds(activePms);
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('reservation-details')
  async getReservationDetails(
    @Req() request,
    @Query('multiunit_id') multiunitId?: string | string[],
    @Query('start_date') startDate?: string,
    @Query('end_date') endDate?: string,
    @Query('limit') limit?: number,
    @Query('skip') skip?: number,
  ) {
    // Convert to array if it's a single value
    const multiunitIds = multiunitId
      ? Array.isArray(multiunitId)
        ? multiunitId
        : [multiunitId]
      : undefined;

    const parsedLimit = limit ? Number(limit) : 20;
    const parsedSkip = skip ? Number(skip) : 0;

    return this.performanceHistoryService.getReservationDetails(
      multiunitIds,
      startDate,
      endDate,
      parsedLimit,
      parsedSkip,
    );
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('daily-rates')
  async getDailyRates(
    @Req() request,
    @Query('multiunit_id') multiunitId?: string | string[],
    @Query('start_date') startDate?: string,
    @Query('end_date') endDate?: string,
    @Query('city') city?: string,
  ) {
    // Convert to array if it's a single value
    const multiunitIds = multiunitId
      ? Array.isArray(multiunitId)
        ? multiunitId
        : [multiunitId]
      : undefined;

    return this.dailyRatesService.getDailyRates(
      multiunitIds,
      startDate,
      endDate,
      city,
    );
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('daily-rates-mongo')
  async getDailyRatesMongo(
    @Req() request,
    @Query('multiunit_id') multiunitId?: string | string[],
    @Query('start_date') startDate?: string,
    @Query('end_date') endDate?: string,
    @Query('min_los') minLos?: number,
    @Query('max_los') maxLos?: number,
    @Query('channel') channel?: string,
    @Query('priceChoice') priceChoice?: string,
    // @Query('city') city?: string,
  ) {
    // Convert to array if it's a single value
    const multiunitIds = multiunitId
      ? Array.isArray(multiunitId)
        ? multiunitId
        : [multiunitId]
      : undefined;

    channel = channel == 'all' ? undefined : channel;

    return this.dailyRatesService.getDailyRatesMongo(
      multiunitIds,
      startDate,
      endDate,
      minLos,
      maxLos,
      channel,
      priceChoice,
      // city,
    );
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('los-bucket-summary')
  async getLosBucketSummary(
    @Req() request,
    @Query('multiunit_id') multiunitId?: string | string[],
    @Query('start_date') startDate?: string,
    @Query('end_date') endDate?: string,
    @Query('min_los') minLos?: number,
    @Query('max_los') maxLos?: number,
    @Query('custom_range_start') customRangeStart?: number,
    @Query('custom_range_end') customRangeEnd?: number,
    @Query('channel') channel?: string,
    @Query('priceChoice') priceChoice?: string,
    // @Query('city') city?: string,
  ) {
    // Convert to array if it's a single value
    const multiunitIds = multiunitId
      ? Array.isArray(multiunitId)
        ? multiunitId
        : [multiunitId]
      : undefined;

    channel = channel == 'all' ? undefined : channel;

    return this.dailyRatesService.getLosBucketSummary(
      multiunitIds,
      startDate,
      endDate,
      minLos,
      maxLos,
      customRangeStart,
      customRangeEnd,
      channel,
      priceChoice,
      // city,
    );
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('los-stats')
  async getLosStats(
    @Req() request,
    @Query('multiunit_id') multiunitId?: string | string[],
    @Query('start_date') startDate?: string,
    @Query('end_date') endDate?: string,
    @Query('min_los') minLos?: number,
    @Query('max_los') maxLos?: number,
    @Query('channel') channel?: string,
    // @Query('city') city?: string,
  ) {
    // Convert to array if it's a single value
    const multiunitIds = multiunitId
      ? Array.isArray(multiunitId)
        ? multiunitId
        : [multiunitId]
      : undefined;

    channel = channel == 'all' ? undefined : channel;

    return this.dailyRatesService.getLosStats(
      multiunitIds,
      startDate,
      endDate,
      minLos,
      maxLos,
      channel,
      // city,
    );
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('revenue-by-day-type')
  async getRevenueByDayType(
    @Req() request,
    @Query('multiunit_id') multiunitId?: string | string[],
    @Query('start_date') startDate?: string,
    @Query('end_date') endDate?: string,
    @Query('priceChoice') priceChoice?: string,
    // @Query('city') city?: string,
  ) {
    // Convert to array if it's a single value
    const multiunitIds = multiunitId
      ? Array.isArray(multiunitId)
        ? multiunitId
        : [multiunitId]
      : undefined;

    return this.dailyRatesService.getRevenueByDayType(
      multiunitIds,
      startDate,
      endDate,
      priceChoice,
      // city,
    );
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('lead-time-stats')
  async getLeadTimeStats(
    @Req() request,
    @Query('multiunit_id') multiunitId?: string | string[],
    @Query('start_date') startDate?: string,
    @Query('end_date') endDate?: string,
    @Query('min_los') minLos?: number,
    @Query('max_los') maxLos?: number,
    @Query('channel') channel?: string,
    // @Query('city') city?: string,
  ) {
    // Convert to array if it's a single value
    const multiunitIds = multiunitId
      ? Array.isArray(multiunitId)
        ? multiunitId
        : [multiunitId]
      : undefined;

    channel = channel == 'all' ? undefined : channel;

    return this.dailyRatesService.getLeadTimeStats(
      multiunitIds,
      startDate,
      endDate,
      minLos,
      maxLos,
      channel,
      // city,
    );
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('lead-time-distribution')
  async getLeadTimeDistribution(
    @Req() request,
    @Query('multiunit_id') multiunitId?: string | string[],
    @Query('start_date') startDate?: string,
    @Query('end_date') endDate?: string,
    @Query('min_los') minLos?: number,
    @Query('max_los') maxLos?: number,
    @Query('channel') channel?: string,
    // @Query('city') city?: string,
  ) {
    // Convert to array if it's a single value
    const multiunitIds = multiunitId
      ? Array.isArray(multiunitId)
        ? multiunitId
        : [multiunitId]
      : undefined;

    channel = channel == 'all' ? undefined : channel;

    return this.dailyRatesService.getLeadTimeDistribution(
      multiunitIds,
      startDate,
      endDate,
      minLos,
      maxLos,
      channel,
      // city,
    );
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('compare-revenue-graph')
  async getCompareRevenueGraph(
    @Req() request,
    @Query('multiunit_id') multiunitId?: string | string[],
    @Query('start_date') startDate?: string,
    @Query('end_date') endDate?: string,
    @Query('min_los') minLos?: number,
    @Query('max_los') maxLos?: number,
    @Query('channel') channel?: string,
    @Query('priceChoice') priceChoice?: string,
    // @Query('city') city?: string,
  ) {
    // Convert to array if it's a single value
    const multiunitIds = multiunitId
      ? Array.isArray(multiunitId)
        ? multiunitId
        : [multiunitId]
      : undefined;

    channel = channel == 'all' ? undefined : channel;

    return this.dailyRatesService.getCompareRevenueGraph(
      multiunitIds,
      startDate,
      endDate,
      minLos,
      maxLos,
      channel,
      priceChoice,
      // city,
    );
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('channel-stats')
  async getChannelStats(
    @Req() request,
    @Query('multiunit_id') multiunitId?: string | string[],
    @Query('start_date') startDate?: string,
    @Query('end_date') endDate?: string,
    @Query('min_los') minLos?: number,
    @Query('max_los') maxLos?: number,
    @Query('channel') channel?: string,
    @Query('priceChoice') priceChoice?: string,
    // @Query('city') city?: string,
  ) {
    // Convert to array if it's a single value
    const multiunitIds = multiunitId
      ? Array.isArray(multiunitId)
        ? multiunitId
        : [multiunitId]
      : undefined;

    channel = channel == 'all' ? undefined : channel;

    return this.dailyRatesService.getChannelStats(
      multiunitIds,
      startDate,
      endDate,
      minLos,
      maxLos,
      channel,
      priceChoice,
      // city,
    );
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('revenue-by-multiunit')
  async getRevenueByMultiUnit(
    @Req() request,
    @Query('multiunit_id') multiunitId?: string | string[],
    @Query('start_date') startDate?: string,
    @Query('end_date') endDate?: string,
    @Query('priceChoice') priceChoice?: string,
    // @Query('city') city?: string,
  ) {
    // Convert to array if it's a single value
    const multiunitIds = multiunitId
      ? Array.isArray(multiunitId)
        ? multiunitId
        : [multiunitId]
      : undefined;

    return this.dailyRatesService.getRevenueByMultiUnit(
      multiunitIds,
      startDate,
      endDate,
      priceChoice,
      // city,
    );
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('reservation-stats')
  async getReservationStats(
    @Req() request,
    @Query('multiunit_id') multiunitId?: string | string[],
    @Query('start_date') startDate?: string,
    @Query('end_date') endDate?: string,
    @Query('min_los') minLos?: number,
    @Query('max_los') maxLos?: number,
    @Query('channel') channel?: string,
    // @Query('city') city?: string,
  ) {
    // Convert to array if it's a single value
    const multiunitIds = multiunitId
      ? Array.isArray(multiunitId)
        ? multiunitId
        : [multiunitId]
      : undefined;

    channel = channel == 'all' ? undefined : channel;

    return this.dailyRatesService.getReservationStats(
      multiunitIds,
      startDate,
      endDate,
      minLos,
      maxLos,
      channel,
      // city,
    );
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('booking-velocity-stats')
  async getBookingVelocityStats(
    @Req() request,
    @Query('multiunit_id') multiunitId?: string | string[],
    @Query('start_date') startDate?: string,
    @Query('end_date') endDate?: string,
    @Query('target_start_date') targetStartDate?: string,
    @Query('target_end_date') targetEndDate?: string,
    @Query('min_los') minLos?: number,
    @Query('max_los') maxLos?: number,
    @Query('channel') channel?: string,
  ) {
    // Convert to array if it's a single value
    const multiunitIds = multiunitId
      ? Array.isArray(multiunitId)
        ? multiunitId
        : [multiunitId]
      : undefined;

    channel = channel == 'all' ? undefined : channel;

    return this.dailyRatesService.getBookingVelocityStats(
      multiunitIds,
      startDate,
      endDate,
      targetStartDate,
      targetEndDate,
      minLos,
      maxLos,
      channel,
    );
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('channel-nightly-rates')
  async getChannelNightlyRates(
    @Req() request,
    @Query('multiunit_id') multiunitId?: string | string[],
    @Query('start_date') startDate?: string,
    @Query('end_date') endDate?: string,
    @Query('min_los') minLos?: number,
    @Query('max_los') maxLos?: number,
    @Query('channel') channel?: string,
    @Query('priceChoice') priceChoice?: string,
    // @Query('city') city?: string,
  ) {
    // Convert to array if it's a single value
    const multiunitIds = multiunitId
      ? Array.isArray(multiunitId)
        ? multiunitId
        : [multiunitId]
      : undefined;

    channel = channel == 'all' ? undefined : channel;
    return this.dailyRatesService.getChannelNightlyRates(
      multiunitIds,
      startDate,
      endDate,
      minLos,
      maxLos,
      channel,
      priceChoice,
      // city,
    );
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('channel-sum-rates')
  async getChannelSumRates(
    @Req() request,
    @Query('multiunit_id') multiunitId?: string | string[],
    @Query('start_date') startDate?: string,
    @Query('end_date') endDate?: string,
    @Query('min_los') minLos?: number,
    @Query('max_los') maxLos?: number,
    @Query('channel') channel?: string,
    @Query('priceChoice') priceChoice?: string,
    // @Query('city') city?: string,
  ) {
    // Convert to array if it's a single value
    const multiunitIds = multiunitId
      ? Array.isArray(multiunitId)
        ? multiunitId
        : [multiunitId]
      : undefined;

    channel = channel == 'all' ? undefined : channel;

    return this.dailyRatesService.getChannelSumRates(
      multiunitIds,
      startDate,
      endDate,
      minLos,
      maxLos,
      channel,
      priceChoice,
      // city,
    );
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('daily-rates/multiunit-ids')
  async getDailyRatesUniqueMultiunitIds(@Req() request) {
    const email = request.user.email;
    const activePms = await this.apikeyService.activePms(email);
    if (!activePms || activePms.length === 0) {
      throw new NotFoundException('Please add or activate a PMS first');
    }
    // Pass the activePms to the service to filter IDs by user's active PMS
    return this.dailyRatesService.getUniqueMultiunitIds(activePms, email);
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('daily-rates/cities')
  async getDailyRatesUniqueCities(@Req() request) {
    const email = request.user.email;
    const activePms = await this.apikeyService.activePms(email);
    if (!activePms || activePms.length === 0) {
      throw new NotFoundException('Please add or activate a PMS first');
    }
    return this.dailyRatesService.getUniqueCities(activePms, email);
  }

  @UseGuards(JwtSimplifiedGuard)
  @Get('booking-velocity')
  async getBookingVelocity(
    @Req() request,
    @Query('multiunit_id') multiunitId?: string | string[],
    @Query('start_date') startDate?: string,
    @Query('end_date') endDate?: string,
    @Query('target_start_date') targetStartDate?: string,
    @Query('target_end_date') targetEndDate?: string,
  ) {
    const multiunitIds = multiunitId
      ? Array.isArray(multiunitId)
        ? multiunitId
        : [multiunitId]
      : undefined;

    return this.dailyRatesService.getBookingVelocity(
      multiunitIds,
      startDate,
      endDate,
      targetStartDate,
      targetEndDate,
    );
  }
}
