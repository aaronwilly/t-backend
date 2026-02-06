import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { RecommendationsService } from './recommendations.service';

@ApiTags('recommendations')
@Controller('recommendations')
export class RecommendationsController {
  constructor(
    private readonly recommendationsService: RecommendationsService,
  ) {}

  @Post('generate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Generate Recommendations' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        reservation_id: { type: 'string' },
        max_recommendations: { type: 'number' },
      },
      required: ['reservation_id'],
      example: { reservation_id: 'string', max_recommendations: 10 },
    },
  })
  @ApiResponse({ status: 200, description: 'Recommendations generated' })
  async generate(@Body() body: any) {
    return this.recommendationsService.generate(body);
  }
}
