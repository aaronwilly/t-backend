import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
  Query,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBody,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { BuildingBoxMappingService } from './building-box-mapping.service';
import { JwtSimplifiedGuard } from 'src/reservation-history/auth/jwt-simplified.guard';
import {
  CreateBuildingBoxMappingDto,
  UpdateBuildingBoxMappingDto,
  AssignBoxToBuildingDto,
  BulkAssignBoxesDto,
  BoxDto,
} from './dto/building-box-mapping.dto';

@ApiTags('Building Box Mapping')
@Controller('zendesk-keycafe/building-box-mapping')
export class BuildingBoxMappingController {
  constructor(
    private readonly buildingBoxMappingService: BuildingBoxMappingService,
  ) {}

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Get('available-boxes')
  @ApiOperation({
    summary: 'Get all available boxes that are not assigned to any building',
  })
  @ApiResponse({
    status: 200,
    description: 'List of available boxes returned successfully',
    type: [BoxDto],
  })
  async getAvailableBoxes(): Promise<BoxDto[]> {
    return this.buildingBoxMappingService.getAllAvailableBoxes();
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Get('all-boxes')
  @ApiOperation({ summary: 'Get all boxes from Keycafe API' })
  @ApiResponse({
    status: 200,
    description: 'List of all boxes returned successfully',
    type: [BoxDto],
  })
  async getAllBoxes(): Promise<BoxDto[]> {
    return this.buildingBoxMappingService.getAllBoxes();
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Post('create')
  @ApiOperation({ summary: 'Create building box mapping with multiple boxes' })
  @ApiBody({ type: CreateBuildingBoxMappingDto })
  @ApiResponse({
    status: 201,
    description: 'Building box mapping created successfully',
  })
  async createBuildingBoxMapping(@Body() dto: CreateBuildingBoxMappingDto) {
    return this.buildingBoxMappingService.createBuildingBoxMapping(dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Post('assign-single')
  @ApiOperation({ summary: 'Assign a single box to a building' })
  @ApiBody({ type: AssignBoxToBuildingDto })
  @ApiResponse({
    status: 201,
    description: 'Box assigned to building successfully',
  })
  async assignBoxToBuilding(@Body() dto: AssignBoxToBuildingDto) {
    return this.buildingBoxMappingService.assignBoxToBuilding(dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Post('bulk-assign')
  @ApiOperation({ summary: 'Bulk assign multiple boxes to a building' })
  @ApiBody({ type: BulkAssignBoxesDto })
  @ApiResponse({
    status: 201,
    description: 'Boxes assigned to building successfully',
  })
  async bulkAssignBoxes(@Body() dto: BulkAssignBoxesDto) {
    return this.buildingBoxMappingService.bulkAssignBoxes(dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Get('mappings')
  @ApiOperation({
    summary: 'Get all building box mappings grouped by building',
  })
  @ApiResponse({
    status: 200,
    description: 'Building box mappings returned successfully',
  })
  async getAllBuildingBoxMappings() {
    return this.buildingBoxMappingService.getAllBuildingBoxMappings();
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Get('mappings/:buildingName')
  @ApiOperation({ summary: 'Get box mappings for a specific building' })
  @ApiParam({
    name: 'buildingName',
    type: String,
    description: 'Building name',
  })
  @ApiResponse({
    status: 200,
    description: 'Building box mappings returned successfully',
  })
  async getBuildingBoxMappings(@Param('buildingName') buildingName: string) {
    return this.buildingBoxMappingService.getBuildingBoxMappings(buildingName);
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Put('mapping/:id')
  @ApiOperation({ summary: 'Update a building box mapping' })
  @ApiParam({ name: 'id', type: String, description: 'Mapping ID' })
  @ApiBody({ type: UpdateBuildingBoxMappingDto })
  @ApiResponse({
    status: 200,
    description: 'Building box mapping updated successfully',
  })
  async updateBuildingBoxMapping(
    @Param('id') id: string,
    @Body() dto: UpdateBuildingBoxMappingDto,
  ) {
    return this.buildingBoxMappingService.updateBuildingBoxMapping(id, dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Delete('mapping/:id')
  @ApiOperation({ summary: 'Delete a building box mapping' })
  @ApiParam({ name: 'id', type: String, description: 'Mapping ID' })
  @ApiResponse({
    status: 200,
    description: 'Building box mapping deleted successfully',
  })
  async deleteBuildingBoxMapping(@Param('id') id: string) {
    return this.buildingBoxMappingService.deleteBuildingBoxMapping(id);
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Delete('remove-box/:boxId')
  @ApiOperation({ summary: 'Remove a box from its assigned building' })
  @ApiParam({ name: 'boxId', type: String, description: 'Box ID' })
  @ApiResponse({
    status: 200,
    description: 'Box removed from building successfully',
  })
  async removeBoxFromBuilding(@Param('boxId') boxId: string) {
    return this.buildingBoxMappingService.removeBoxFromBuilding(boxId);
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @Get('buildings')
  @ApiOperation({
    summary: 'Get all distinct buildings that have box mappings',
  })
  @ApiResponse({
    status: 200,
    description: 'List of buildings returned successfully',
  })
  async getDistinctBuildings() {
    return this.buildingBoxMappingService.getDistinctBuildings();
  }
}
