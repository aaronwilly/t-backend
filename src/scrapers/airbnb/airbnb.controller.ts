import {
  Controller,
  Post,
  Body,
  Headers,
  UnauthorizedException,
  Get,
  Param,
  NotFoundException,
  Query,
} from '@nestjs/common';
import { AirbnbService } from './airbnb.service';
import {
  ApiOperation,
  ApiTags,
  ApiHeader,
  ApiResponse,
  ApiQuery,
} from '@nestjs/swagger';
import { keys } from '../../configs/keys';
import { ScrapeRequestTrigger } from '../schemas/scrape-request.schema';
import { FindScrapeRequestsDto } from '../dto/find-scrape-requests.dto';

@ApiTags('scrapers')
@Controller('scrapers/airbnb')
export class AirbnbController {
  constructor(private readonly airbnbService: AirbnbService) {}

  @Post('scrape')
  @ApiOperation({ summary: 'Trigger Airbnb scraping process' })
  @ApiHeader({
    name: 'x-api-key',
    description: 'API Key for authentication',
    required: true,
  })
  @ApiResponse({
    status: 200,
    description: 'Scraping job started successfully',
    schema: {
      properties: {
        requestId: { type: 'string' },
        status: { type: 'string' },
        foundListings: { type: 'number' },
        scrapedUrls: { type: 'array', items: { type: 'string' } },
      },
    },
  })
  async scrape(
    @Headers('x-api-key') apiKey: string,
    @Body() body: { propertiesUrl: string[] },
  ) {
    // Check if API key matches the one in environment variables
    if (apiKey !== keys.scraperApiAuth) {
      throw new UnauthorizedException('Invalid API key');
    }
    return this.airbnbService.scrapeAndStore(
      body.propertiesUrl,
      ScrapeRequestTrigger.API,
    );
  }

  @Get('scrape-requests/:id')
  @ApiOperation({ summary: 'Get status of a scrape request' })
  @ApiHeader({
    name: 'x-api-key',
    description: 'API Key for authentication',
    required: true,
  })
  @ApiResponse({
    status: 200,
    description: 'Scrape request details',
    schema: {
      properties: {
        status: {
          type: 'string',
          enum: ['pending', 'in_progress', 'finished', 'failed'],
        },
        scrapedUrls: { type: 'array', items: { type: 'string' } },
        startTime: { type: 'string', format: 'date-time' },
        finishTime: { type: 'string', format: 'date-time' },
        trigger: { type: 'string', enum: ['api', 'cron'] },
        error: { type: 'string' },
      },
    },
  })
  async getScrapeRequestStatus(
    @Headers('x-api-key') apiKey: string,
    @Param('id') requestId: string,
  ) {
    if (apiKey !== keys.scraperApiAuth) {
      throw new UnauthorizedException('Invalid API key');
    }

    const request = await this.airbnbService.findScrapeRequestById(requestId);
    if (!request) {
      throw new NotFoundException('Scrape request not found');
    }

    return request;
  }

  @Get('scrape-requests')
  @ApiOperation({
    summary: 'Get all scrape requests with pagination and filters',
  })
  @ApiHeader({
    name: 'x-api-key',
    description: 'API Key for authentication',
    required: true,
  })
  @ApiResponse({
    status: 200,
    description: 'List of scrape requests',
    schema: {
      properties: {
        data: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              status: {
                type: 'string',
                enum: ['pending', 'in_progress', 'finished', 'failed'],
              },
              scrapedUrls: { type: 'array', items: { type: 'string' } },
              startTime: { type: 'string', format: 'date-time' },
              finishTime: { type: 'string', format: 'date-time' },
              trigger: { type: 'string', enum: ['api', 'cron'] },
              error: { type: 'string' },
            },
          },
        },
        pagination: {
          type: 'object',
          properties: {
            total: { type: 'number' },
            page: { type: 'number' },
            limit: { type: 'number' },
            totalPages: { type: 'number' },
          },
        },
      },
    },
  })
  async getScrapeRequests(
    @Headers('x-api-key') apiKey: string,
    @Query() query: FindScrapeRequestsDto,
  ) {
    if (apiKey !== keys.scraperApiAuth) {
      throw new UnauthorizedException('Invalid API key');
    }

    return this.airbnbService.findScrapeRequests(
      query.status,
      query.page,
      query.limit,
    );
  }
}
