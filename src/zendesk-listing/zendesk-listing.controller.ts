import {
  Controller,
  Get,
  Post,
  Put,
  Query,
  Body,
  UseGuards,
  BadRequestException,
  Param,
  Req,
} from '@nestjs/common';
import { ZendeskListingService } from './zendesk-listing.service';
import { FindListingsDto } from 'src/pms/dto/find-listings.dto';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { JwtSimplifiedGuard } from 'src/reservation-history/auth/jwt-simplified.guard';
import { UpdateListingFieldDto } from './dto/update-listing-field.dto';
import {
  UpdateBuildingParkingSpotsDto,
  GetBuildingParkingSpotsResponseDto,
} from './dto/update-building-parking-spots.dto';

@ApiTags('Zendesk Listings')
@ApiBearerAuth()
@UseGuards(JwtSimplifiedGuard, RolesGuard)
@Controller('zendesk-listing')
export class ZendeskListingController {
  constructor(private readonly zendeskListingService: ZendeskListingService) {}

  @Get('listings')
  findListings(@Query() query: FindListingsDto) {
    return this.zendeskListingService.findListings(query);
  }

  @Post('manual-sync')
  async manualSync(
    @Body()
    body: {
      apiKeyId: string;
    },
  ) {
    if (!body.apiKeyId) {
      throw new BadRequestException('Missing apiKeyId in body');
    }
    return await this.zendeskListingService.manualSyncMultiunitCoordinatesAndImages(
      body,
    );
  }

  @Get(':internalName')
  async getSingleListing(@Param('internalName') internalName: string) {
    return this.zendeskListingService.findSingleListing(internalName);
  }

  @Get('logs/by-listing')
  async getLogsByListing(@Query('listingName') listingName: string) {
    if (!listingName) {
      throw new BadRequestException('listingName is required');
    }
    const logs =
      await this.zendeskListingService.getLogsByListingName(listingName);
    return { data: logs };
  }

  @Post('update-field')
  async updateListingField(@Body() dto: UpdateListingFieldDto, @Req() request) {
    const email = request.user.email;
    return this.zendeskListingService.updateListingField(dto, email);
  }

  @Get('buildings/parking-spots')
  @ApiOperation({
    summary: 'Get all buildings with their parking spot configurations',
    description:
      'Returns a list of all buildings with their valid parking spots and usage statistics',
  })
  @ApiResponse({
    status: 200,
    description: 'List of buildings with parking spot configurations',
  })
  async getAllBuildingsParkingSpots() {
    return this.zendeskListingService.getAllBuildingsParkingSpots();
  }

  @Get('buildings/:buildingName/parking-spots')
  @ApiOperation({
    summary: 'Get parking spot configuration for a specific building',
    description: 'Returns valid parking spots and current usage for a building',
  })
  @ApiParam({
    name: 'buildingName',
    description: 'Name of the building',
    example: 'Building A',
  })
  @ApiResponse({
    status: 200,
    description: 'Parking spot configuration and usage',
    type: GetBuildingParkingSpotsResponseDto,
  })
  async getBuildingParkingSpots(@Param('buildingName') buildingName: string) {
    return this.zendeskListingService.getBuildingParkingSpots(buildingName);
  }

  @Put('buildings/parking-spots')
  @ApiOperation({
    summary: 'Update valid parking spots for a building',
    description:
      'Set the list of valid parking spot numbers for a building. ' +
      'Apartments in this building will only be allowed to use parking spots from this list.',
  })
  @ApiResponse({
    status: 200,
    description: 'Parking spots updated successfully',
  })
  async updateBuildingParkingSpots(@Body() dto: UpdateBuildingParkingSpotsDto) {
    return this.zendeskListingService.updateBuildingParkingSpots(
      dto.buildingName,
      dto.validParkingSpots,
    );
  }
}
