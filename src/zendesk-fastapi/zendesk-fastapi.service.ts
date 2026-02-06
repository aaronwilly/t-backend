import { Injectable, BadRequestException } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { ShiftReportResponseDto } from './dto/shift-report-response.dto';

@Injectable()
export class ZendeskFastapiService {
  constructor(private readonly httpService: HttpService) {}

  /**
   * Fetch shift report from external API
   * @param type - Type of report: 'concise', 'detailed', or 'issues_specific'
   * @returns Promise<ShiftReportResponseDto>
   */
  async getShiftReport(
    type: 'concise' | 'detailed' | 'issues_specific' = 'concise',
  ): Promise<ShiftReportResponseDto> {
    const url = `https://fast.gptpricing.com/conversation/get-latest-shift-report/${type}`;

    const headers = {
      'Content-Type': 'application/json',
      'Cache-control': 'no-cache',
    };

    try {
      const response = await firstValueFrom(
        this.httpService.get(url, { headers }),
      );
      return response.data;
    } catch (error) {
      console.log('Error retrieving shift report:', error);
      throw new BadRequestException(
        `Failed to retrieve ${type} shift report from external API.`,
      );
    }
  }

  /**
   * Get all three types of shift reports
   * @returns Promise<{ concise: ShiftReportResponseDto, detailed: ShiftReportResponseDto, issues_specific: ShiftReportResponseDto }>
   */
  async getAllShiftReports(): Promise<{
    detailed: ShiftReportResponseDto;
  }> {
    try {
      const [detailed] = await Promise.all([this.getShiftReport('detailed')]);

      return {
        detailed,
      };
    } catch (error) {
      console.log('Error retrieving all shift reports:', error);
      throw new BadRequestException(
        'Failed to retrieve all shift reports from external API.',
      );
    }
  }

  /**
   * Regenerate shift report with optional date parameters
   * @param startDate - Optional start date for the report
   * @param endDate - Optional end date for the report
   * @returns Promise<string> - The generated shift report
   */
  async regenerateShiftReport(
    startDate?: string,
    endDate?: string,
  ): Promise<string> {
    const url = 'https://fast.gptpricing.com/conversation/shift-report';

    const headers = {
      'Content-Type': 'application/json',
      'Cache-control': 'no-cache',
    };

    // Build query parameters
    const params = new URLSearchParams();
    if (startDate) {
      params.append('start_date', startDate);
    }
    if (endDate) {
      params.append('end_date', endDate);
    }

    const fullUrl = params.toString() ? `${url}?${params.toString()}` : url;

    try {
      const response = await firstValueFrom(
        this.httpService.get(fullUrl, { headers }),
      );
      console.log('Response from regenerate shift report:', response.data);

      return response.data;
    } catch (error) {
      console.log('Error regenerating shift report:', error);
      throw new BadRequestException(
        'Failed to regenerate shift report from external API.',
      );
    }
  }

  /**
   * Query conversation with a question and reservation ID
   * @param query - The query/question to ask
   * @param reservationId - The reservation ID to query about
   * @returns Promise<any> - The conversation query response
   */
  async queryConversation(query: string, reservationId: string): Promise<any> {
    const url = 'https://fast.gptpricing.com/conversation/query-conversation';

    const headers = {
      'Content-Type': 'application/json',
      accept: 'application/json',
    };

    // Build query parameters
    const params = new URLSearchParams();
    params.append('query', query);
    params.append('reservation_id', reservationId);

    const fullUrl = `${url}?${params.toString()}`;

    try {
      const response = await firstValueFrom(
        this.httpService.post(fullUrl, {}, { headers }),
      );
      console.log('Response from query conversation:', response.data);

      return response.data;
    } catch (error) {
      console.log('Error querying conversation:', error);
      throw new BadRequestException(
        'Failed to query conversation from external API.',
      );
    }
  }
}
