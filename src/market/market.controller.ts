import {
  Body,
  Controller,
  Get,
  Headers,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Query,
  Request,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { MarketService } from './market.service';
import {
  DeletePricingDto,
  TriggerPricingDto,
  UpdatePricingBodyDto,
} from './dto/update-pricing-body-dto';
import {
  CreatePriceParamsDto,
  FindPriceParamsDto,
  FindPricingParamsDto,
} from './dto/find-pricing-params.dto';
import { ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import {
  FindCitiesParamsDto,
  FindCitiesResponseDto,
  UpdateCityBodyDto,
} from './dto/find-cities.dto';
import {
  FindMultiCalendarDto,
  GroupedDataDto,
} from './dto/find-multi-calendar.dto';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { Roles } from 'src/auth/role/roles.decorator';
import { Role } from 'src/auth/enums/role.enum';
import {
  TokenEmail,
  tokenEmail as JwtTokenEmail,
} from 'src/decorators/tokenEmail.decorator';
import {
  FspMeltedPriceResponseDto,
  FspNightlyTotalResponseDto,
  GetFspPricingDto,
} from './dto/fsp-pricing.dto';
import {
  GetPricingSnapshotsDto,
  CreatePricingSnapshotDto,
  PricingSnapshotResponseDto,
} from './dto/pricing-snapshot.dto';
import { GptGuestEmail } from 'src/decorators/gptGuestEmail.decorator';

@Controller('market')
export class MarketController {
  constructor(private readonly marketService: MarketService) {}

  @ApiBearerAuth()
  @Get('buildings')
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Fetched buildings successfully',
  })
  findAllBuildings(
    @Query()
    query: {
      page?: number;
      limit?: number;
      search?: string;
      city?: string;
      propertyType?: string;
    },
  ) {
    return this.marketService.findAllBuildings(query);
  }

  // @ApiBearerAuth()
  // @UseGuards(JwtAuthGuard)
  @Get('user-pricings')
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Fetched price params successfully',
    type: FindPriceParamsDto,
  })
  findPriceParams(
    @TokenEmail()
    userData: JwtTokenEmail,
    @Query() query: FindPricingParamsDto,
  ) {
    return this.marketService.findPriceParams(query, userData?.sub || null);
  }
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('multiunit-calendar')
  @UsePipes(new ValidationPipe({ transform: true }))
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Fetched multiunit calendar successfully',
    type: GroupedDataDto,
  })
  getMultiUnitCalendar(
    @Request() req,
    @Query() query: FindMultiCalendarDto,
    @Headers('origin') origin?: string,
  ) {
    let email = req.user.email;

    if (origin) {
      try {
        // Parse origin to safely extract hostname
        const originUrl = new URL(origin);
        const originHost = originUrl.hostname;

        // Check if origin host ends with gptguest.com (supports subdomains too)
        if (originHost.endsWith('gptguest.com')) {
          email = 'michaelort@hyatus.com';
        }
      } catch (e) {
        // Invalid URL format, use default email
        console.warn(`Invalid origin format: ${origin}`);
      }
    }

    return this.marketService.getMultiUnitCalendar(email, query);
  }
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.Admin)
  @Post('add-pricing-params')
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Added pricing params successfully',
  })
  addPricingParams(@Request() req, @Body() body: CreatePriceParamsDto) {
    return this.marketService.addPricingParams(req.user.email, body);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('get-distinct-neighbourhoods')
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Fetched distinct neighbourhoods successfully',
    type: [String],
  })
  findDistinctNeighborhood(@Request() req) {
    return this.marketService.findDistinctNeighborhood(req.user.email);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('get-distinct-property-type')
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Fetched distinct property type successfully',
    type: [String],
  })
  findDistinctPropertyType(@Request() req) {
    return this.marketService.findDistinctPropertyType(req.user.email);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('get-distinct-params')
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Fetched distinct params successfully',
    type: [String],
  })
  findDistinctParams() {
    return this.marketService.findDistinctParams();
  }

  @ApiBearerAuth()
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Fetched cities successfully',
    type: FindCitiesResponseDto,
  })
  @UseGuards(JwtAuthGuard)
  @Get('cities')
  findCities(
    @GptGuestEmail() email: string,
    @Query() query: FindCitiesParamsDto,
  ) {
    return this.marketService.findCities(email, query);
  }

  @Get('user-pricings/:id')
  findOne(
    @Param('id')
    id: number,
  ) {
    return this.marketService.findOne(id);
  }

  // Update pricings
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Updated pricing successfully',
    type: UpdatePricingBodyDto,
  })
  @Post('user-pricings')
  updatePricing(
    @Body()
    updatePricingBodyDto: UpdatePricingBodyDto,
  ) {
    return this.marketService.update(updatePricingBodyDto);
  }

  // This will trigger los_pricing/los_discount_rule_sets/los_discount_prices price update in db
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Updated pricing successfully',
  })
  @Post('trigger-pricing')
  triggerPricing(
    @Body()
    triggerPricingDto: TriggerPricingDto,
  ) {
    return this.marketService.triggerPricing(triggerPricingDto);
  }

  // Delete pricings
  @Post('user-pricings-delete')
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Deleted successfully',
  })
  deletePricing(
    @Body()
    deletePricingDto: DeletePricingDto,
  ) {
    return this.marketService.deletePricing(deletePricingDto);
  }
  // Update city
  @Post('city-update/:id')
  @UseGuards(JwtAuthGuard)
  updateCity(
    @Request() req,
    @Param('id')
    id: string,
    @Body()
    updatePricingBodyDto: UpdateCityBodyDto,
  ) {
    return this.marketService.updateCity(
      req.user.email,
      id,
      updatePricingBodyDto,
    );
  }

  // Delete pricings
  @Post('verify-pricing')
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Verify pricing',
  })
  verifyPricing(@Body() body) {
    console.log('body', body);

    return this.marketService.verifyPricing({
      listings: [],
      title: 'Slack',
    });
  }

  /**
   * Endpoint 1: Get FSP price directly from fspPricingMelted table
   */
  @Get('fsp-pricing/melted')
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Fetched FSP melted price successfully',
    type: FspMeltedPriceResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Price not found for the specified parameters',
  })
  async getFspMeltedPrice(
    @Query() query: GetFspPricingDto,
  ): Promise<FspMeltedPriceResponseDto> {
    const result = await this.marketService.getFspMeltedPrice(query);

    if (!result) {
      throw new NotFoundException(
        'Price not found for the specified parameters',
      );
    }

    return result;
  }

  /**
   * Endpoint 2: Get total FSP price by summing nightly prices
   */
  @Get('fsp-pricing/nightly-total')
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Fetched FSP nightly total successfully',
    type: FspNightlyTotalResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Nightly prices not found for the specified parameters',
  })
  async getFspNightlyTotal(
    @Query() query: GetFspPricingDto,
  ): Promise<FspNightlyTotalResponseDto> {
    const result = await this.marketService.getFspNightlyTotal(query);

    if (!result) {
      throw new NotFoundException(
        'Nightly prices not found for the specified parameters',
      );
    }

    return result;
  }

  /**
   * Create a pricing snapshot for a property
   */
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('pricing-snapshots')
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Pricing snapshot created successfully',
    type: PricingSnapshotResponseDto,
  })
  async createPricingSnapshot(@Body() dto: CreatePricingSnapshotDto) {
    return this.marketService.createPricingSnapshot(dto);
  }

  /**
   * Get pricing snapshots for a property
   */
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('pricing-snapshots')
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Pricing snapshots retrieved successfully',
  })
  async getPricingSnapshots(@Query() dto: GetPricingSnapshotsDto) {
    return this.marketService.getPricingSnapshots(dto);
  }

  /**
   * Generate daily snapshots for all properties
   */
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('generate-daily-snapshots')
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Daily snapshots generated successfully',
  })
  async generateDailySnapshots() {
    await this.marketService.generateDailySnapshots();
    return { message: 'Daily snapshots generated successfully' };
  }

  /**
   * Cleanup old snapshots
   */
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('cleanup-snapshots')
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Old snapshots cleaned up successfully',
  })
  async cleanupSnapshots(@Query('daysToKeep') daysToKeep?: string) {
    const days = daysToKeep ? parseInt(daysToKeep, 10) : 90;
    await this.marketService.cleanupOldSnapshots(days);
    return { message: `Cleaned up snapshots older than ${days} days` };
  }
}
