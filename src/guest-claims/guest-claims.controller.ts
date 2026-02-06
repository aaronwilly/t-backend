import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { GuestClaimsService } from './guest-claims.service';
import { CreateGuestClaimDto } from './dto/create-guest-claim.dto';
import { UpdateGuestClaimDto } from './dto/update-guest-claim.dto';
import { QueryGuestClaimsDto } from './dto/query-guest-claims.dto';
import { ReservationOptionsResponseDto } from './dto/reservation-option.dto';
import { JwtSimplifiedGuard } from '../reservation-history/auth/jwt-simplified.guard';

@ApiTags('guest-claims')
@ApiBearerAuth()
@UseGuards(JwtSimplifiedGuard)
@Controller('guest-claims')
export class GuestClaimsController {
  constructor(private readonly guestClaimsService: GuestClaimsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new guest claim' })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Guest claim created successfully',
  })
  create(@Body() createGuestClaimDto: CreateGuestClaimDto) {
    return this.guestClaimsService.create(createGuestClaimDto);
  }

  @Get()
  @ApiOperation({
    summary: 'Get all guest claims with pagination and filtering',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Guest claims retrieved successfully',
  })
  findAll(@Query() query: QueryGuestClaimsDto) {
    return this.guestClaimsService.findAll(query);
  }

  @Get('reservation-options')
  @ApiOperation({ summary: 'Get reservation options for dropdown' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Reservation options retrieved successfully',
    type: ReservationOptionsResponseDto,
  })
  getReservationOptions(@Query('search') search?: string) {
    return this.guestClaimsService.getReservationOptions(search);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a guest claim by ID' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Guest claim retrieved successfully',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Guest claim not found',
  })
  findOne(@Param('id') id: string) {
    return this.guestClaimsService.findOne(+id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a guest claim' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Guest claim updated successfully',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Guest claim not found',
  })
  update(
    @Param('id') id: string,
    @Body() updateGuestClaimDto: UpdateGuestClaimDto,
  ) {
    return this.guestClaimsService.update(+id, updateGuestClaimDto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a guest claim' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Guest claim deleted successfully',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Guest claim not found',
  })
  remove(@Param('id') id: string) {
    return this.guestClaimsService.remove(+id);
  }
}
