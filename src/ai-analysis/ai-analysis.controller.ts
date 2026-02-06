import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { AiAnalysisService, AiAnalysisRawRow, BuildingKpisResult, CityKpisResult } from './ai-analysis.service';
import { BuildingKpisQueryDto } from './building-kpis-query.dto';
import { RawDataQueryDto } from './raw-data-query.dto';

@ApiTags('ai-analysis')
@Controller('ai-analysis')
export class AiAnalysisController {
  constructor(private readonly aiAnalysisService: AiAnalysisService) {}

  @Get('buildings/kpis')
  @ApiOkResponse({ description: 'KPIs per building for reservations + conversation summaries in a date range' })
  getBuildingsKpis(@Query() query: BuildingKpisQueryDto): Promise<BuildingKpisResult[]> {
    return this.aiAnalysisService.getBuildingKpis(query);
  }

  @Get('cities/kpis')
  @ApiOkResponse({ description: 'KPIs per city for reservations + conversation summaries in a date range' })
  getCitiesKpis(@Query() query: BuildingKpisQueryDto): Promise<CityKpisResult[]> {
    return this.aiAnalysisService.getCityKpis(query);
  }

  @Get('raw')
  @ApiOkResponse({ description: 'Raw reservations + conversation summaries data in a date range' })
  getRawData(@Query() query: RawDataQueryDto): Promise<AiAnalysisRawRow[]> {
    return this.aiAnalysisService.getRawData(query);
  }
}

