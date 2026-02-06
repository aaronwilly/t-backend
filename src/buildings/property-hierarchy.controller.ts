import {
  Controller,
  UseGuards,
  Get,
  Param,
  Post,
  Body,
  Req,
  Put,
  Delete,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtSimplifiedGuard } from 'src/reservation-history/auth/jwt-simplified.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { PropertyHierarchyService } from './property-hierarchy.service';
import { UpdateTableFieldDto } from './dto/change-field.dto';
import { CreateChannelDto, UpdateChannelDto } from './dto/channel.dto';

@ApiTags('Zendesk Units')
@ApiBearerAuth()
@UseGuards(JwtSimplifiedGuard)
@UseGuards(RolesGuard)
@Controller('buildings-portal')
export class PropertyHierarchyController {
  constructor(private readonly service: PropertyHierarchyService) {}

  @Get('hierarchy')
  async getPropertyHierarchy() {
    return this.service.getPropertyHierarchy();
  }

  @Get('buildings')
  async getBuildings() {
    return this.service.getBuildings();
  }

  @Get('multiunits')
  async getMultiunits() {
    return this.service.getMultiunits();
  }

  @Get('apartments')
  async getApartments() {
    return this.service.getApartments();
  }

  @Get('city/:id')
  async getCityById(@Param('id') id: number) {
    return this.service.getCityById(id);
  }

  @Get('building/:id')
  async getBuildingById(@Param('id') id: number) {
    return this.service.getBuildingById(id);
  }

  @Get('multiunit/:id')
  async getMultiunitById(@Param('id') id: number) {
    return this.service.getMultiunitById(id);
  }

  @Get('apartment/:id')
  async getApartmentById(@Param('id') id: number) {
    return this.service.getApartmentById(id);
  }

  @Post('update-field')
  async updateListingField(@Body() dto: UpdateTableFieldDto, @Req() request) {
    const email = request.user.email;
    return this.service.updateTableField(dto, email);
  }

  // Channels endpoints
  @Get('channels')
  async getAllChannels() {
    return this.service.getAllChannels();
  }

  @Get('channels/:id')
  async getChannelById(@Param('id') id: number) {
    return this.service.getChannelById(id);
  }

  @Post('channels')
  async createChannel(@Body() dto: CreateChannelDto) {
    return this.service.createChannel(dto);
  }

  @Put('channels/:id')
  async updateChannel(@Param('id') id: number, @Body() dto: UpdateChannelDto) {
    return this.service.updateChannel(id, dto);
  }

  @Delete('channels/:id')
  async deleteChannel(@Param('id') id: number) {
    return this.service.deleteChannel(id);
  }
}
