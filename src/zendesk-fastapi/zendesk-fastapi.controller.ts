import { Controller, Get, Post, Param, Query } from '@nestjs/common';
import { ZendeskFastapiService } from './zendesk-fastapi.service';
import { ShiftReportResponseDto } from './dto/shift-report-response.dto';

@Controller('zendesk-fastapi')
export class ZendeskFastapiController {
  constructor(private readonly zendeskFastapiService: ZendeskFastapiService) {}

  /**
   * Get all three types of shift reports
   * @returns Promise<{ concise: ShiftReportResponseDto, detailed: ShiftReportResponseDto, issues_specific: ShiftReportResponseDto }>
   */
  @Get('shift-reports')
  async getAllShiftReports(): Promise<{
    detailed: ShiftReportResponseDto;
  }> {
    return this.zendeskFastapiService.getAllShiftReports();
  }

  /**
   * Get a specific type of shift report
   * @param type - Type of report: 'concise', 'detailed', or 'issues_specific'
   * @returns Promise<ShiftReportResponseDto>
   */
  @Get('shift-reports/:type')
  async getShiftReport(
    @Param('type') type: 'concise' | 'detailed' | 'issues_specific',
  ): Promise<ShiftReportResponseDto> {
    return this.zendeskFastapiService.getShiftReport(type);
  }

  /**
   * Regenerate shift report with optional date parameters
   * @param start_date - Optional start date for the report (query parameter)
   * @param end_date - Optional end date for the report (query parameter)
   * @returns Promise<string> - The generated shift report
   */
  @Get('regenerate-shift-report')
  async regenerateShiftReport(
    @Query('start_date') startDate?: string,
    @Query('end_date') endDate?: string,
  ): Promise<string> {
    return this.zendeskFastapiService.regenerateShiftReport(startDate, endDate);
  }

  /**
   * Query conversation with a question and reservation ID
   * @param query - The query/question to ask (query parameter)
   * @param reservation_id - The reservation ID to query about (query parameter)
   * @returns Promise<any> - The conversation query response
   */
  @Post('conversation/query-conversation')
  async queryConversation(
    @Query('query') query: string,
    @Query('reservation_id') reservationId: string,
  ): Promise<any> {
    return this.zendeskFastapiService.queryConversation(query, reservationId);
  }
}
