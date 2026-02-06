import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ApartmentViewsService } from './apartment-views.service';
import {
  CreateApartmentViewDto,
  UpdateApartmentViewDto,
} from './dto/apartment-view.dto';

@ApiTags('apartment-views')
@Controller('apartment-views')
export class ApartmentViewsController {
  constructor(private readonly apartmentViewsService: ApartmentViewsService) {}

  @Get()
  @ApiOperation({ summary: 'Get all apartment views' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'List of apartment views',
  })
  async findAll() {
    return this.apartmentViewsService.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single apartment view by id' })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Apartment view found',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Apartment view not found',
  })
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return this.apartmentViewsService.findOne(id);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new apartment view' })
  @ApiBody({ type: CreateApartmentViewDto })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Apartment view created',
  })
  async create(@Body() dto: CreateApartmentViewDto) {
    return this.apartmentViewsService.create(dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an existing apartment view' })
  @ApiParam({ name: 'id', type: Number })
  @ApiBody({ type: UpdateApartmentViewDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Apartment view updated',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Apartment view not found',
  })
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateApartmentViewDto,
  ) {
    return this.apartmentViewsService.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an apartment view' })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({
    status: HttpStatus.NO_CONTENT,
    description: 'Apartment view deleted',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Apartment view not found',
  })
  async remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    await this.apartmentViewsService.remove(id);
  }
}
