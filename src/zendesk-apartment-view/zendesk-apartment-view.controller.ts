import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ZendeskApartmentViewService } from './zendesk-apartment-view.service';
import { GroupedApartmentResponseDto } from './dto/grouped-apartment-response.dto';
import { CityDto } from './dto/city.dto';
import {
  GetApartmentStatusesDto,
  UpdateApartmentAttrDto,
} from './dto/apartment-status.dto';
import { JwtSimplifiedGuard } from 'src/reservation-history/auth/jwt-simplified.guard';

@ApiTags('ApartmentView')
@ApiBearerAuth()
@UseGuards(JwtSimplifiedGuard)
@Controller('zendesk-apartment-view')
export class ZendeskApartmentViewController {
  constructor(
    private readonly zendeskApartmentViewService: ZendeskApartmentViewService,
  ) {}

  @Get('grouped')
  @ApiOperation({ summary: 'Get grouped apartment data by city' })
  @ApiQuery({ name: 'cities', type: [String], required: true })
  @ApiResponse({ status: 200, type: GroupedApartmentResponseDto })
  async getGroupedApartmentByCities(@Query() query: GetApartmentStatusesDto) {
    return this.zendeskApartmentViewService.getGroupedApartmentByCities(
      query.cities,
      query.date,
      query.showOnly,
      query.buildings,
      query.channels,
    );
  }

  @Get('cities')
  @ApiOperation({ summary: 'Get all available cities' })
  @ApiResponse({ status: 200, type: [CityDto] })
  async getCities() {
    return this.zendeskApartmentViewService.getCities();
  }

  @Patch(':internalName')
  async updateApartmentField(
    @Param('internalName') internalName: string,
    @Body() body: UpdateApartmentAttrDto,
  ) {
    return this.zendeskApartmentViewService.updateAttribute(internalName, body);
  }
}
