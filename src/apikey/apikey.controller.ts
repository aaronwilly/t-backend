import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  UseGuards,
  HttpStatus,
  Request,
  HttpCode,
  Headers,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { ApikeyService } from './apikey.service';
import { CreateApikeyDto } from './dto/create-apikey.dto';
import { AuthService } from 'src/auth/auth.service';
import { ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { ApiKeyResponseDto } from './dto/apikey-response.dto';
import { keys } from '../configs/keys';
import { GuestyService } from 'src/pms/connectorServices/guesty.service';

@Controller('apikey')
export class ApikeyController {
  constructor(
    private readonly apikeyService: ApikeyService,
    private readonly authService: AuthService,
    private readonly guestyService: GuestyService,
  ) {}

  @HttpCode(HttpStatus.CREATED)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'API key created',
  })
  @Post()
  create(@Body() createApikeyDto: CreateApikeyDto, @Request() request) {
    return this.apikeyService.addApiKeyByEmail(
      createApikeyDto,
      request.user.email,
    );
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'API keys returned',
    type: [ApiKeyResponseDto],
  })
  @Get()
  findAll(@Request() request) {
    return this.apikeyService.findAllKeyByEmail({
      email: request.user.email,
    });
  }

  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'API key activated/deactivated',
  })
  @Get('activate/:id')
  toggleActivation(@Param('id') id: string, @Request() request) {
    return this.apikeyService.toggleApiKeyActivation(id, request.user.email);
  }

  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'API key resynced',
  })
  @Get('resync/:id')
  resync(@Param('id') id: string, @Request() request) {
    return this.apikeyService.resyncApiKey(id, request.user.email);
  }

  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiResponse({
    status: HttpStatus.NO_CONTENT,
    description: 'API key deleted',
  })
  @Delete(':id')
  remove(@Param('id') id: string, @Request() request) {
    return this.apikeyService.removeApiKey(id, request.user.email);
  }

  @Get('token')
  async getToken(
    @Headers('x-auth-key') authKey: string,
    @Query('name') name: string,
  ) {
    if (!authKey || authKey !== keys.guestyFetchTokenKey) {
      throw new UnauthorizedException('Invalid authentication key');
    }
    try {
      await this.guestyService.refreshTokenForApiKey(name);
      const token = await this.guestyService.getDecryptedToken(name);
      return { success: true, token };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }
}
