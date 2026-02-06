import { Controller, Get, Post, Param, Body } from '@nestjs/common';
import { CleaningAssignmentsService } from './cleaning-assignments.service';

@Controller('cleaning-assignments')
export class CleaningAssignmentsController {
  constructor(
    private readonly cleaningAssignmentsService: CleaningAssignmentsService,
  ) {}

  @Post('analysis-results/replace-all')
  async replaceAllAnalysisResults(
    @Body()
    results: Array<{
      date: string;
      city: string;
      suggested: {
        assignments: any[];
        messages: any[];
      };
      unassignedTasks: any[];
      withAssignments: any[];
    }>,
  ): Promise<any[]> {
    return await this.cleaningAssignmentsService.replaceAllAnalysisResults(
      results,
    );
  }

  @Get('analysis-results')
  async getAllAnalysisResults(): Promise<any[]> {
    return await this.cleaningAssignmentsService.getAllAnalysisResults();
  }

  @Get('analysis-results/city/:city')
  async getAnalysisResultsByCity(@Param('city') city: string): Promise<any[]> {
    return await this.cleaningAssignmentsService.getAnalysisResultsByCity(city);
  }
}
