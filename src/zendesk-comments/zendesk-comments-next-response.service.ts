import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { timeout } from 'rxjs/operators';

@Injectable()
export class ZendeskCommentsNextResponseService {
  private readonly logger = new Logger(ZendeskCommentsNextResponseService.name);

  constructor(private httpService: HttpService) {}

  async generateNextResponse({
    ticketId,
    reservationId,
    internalName,
    searchFacts = true,
  }: {
    ticketId: string | number;
    reservationId?: string | number | null;
    internalName?: string | null;
    searchFacts?: boolean;
  }): Promise<string> {
    const url =
      'https://fast.gptpricing.com/reservations_response/generate-reservation-response';

    // Build query parameters
    const params = new URLSearchParams();
    params.append('ticket_id', String(ticketId));
    params.append('search_facts', String(searchFacts));

    if (reservationId) {
      params.append('reservation_id', String(reservationId));
    }

    if (internalName) {
      params.append('internal_name', String(internalName));
    }

    const fullUrl = `${url}?${params.toString()}`;

    try {
      this.logger.log(`Generating next response for ticket ${ticketId}`);

      const response = await firstValueFrom(
        this.httpService
          .post(fullUrl, '', {
            headers: {
              accept: 'application/json',
            },
            timeout: 120000, // 120 seconds (2 minutes) in milliseconds
          })
          .pipe(timeout(121000)), // Adding a slightly larger timeout for the Observable
      );

      if (response.data?.success && response.data?.result) {
        this.logger.log(
          `Successfully generated response for ticket ${ticketId}`,
        );
        return response.data.result;
      } else {
        throw new BadRequestException(
          'Invalid response from next response API',
        );
      }
    } catch (error) {
      this.logger.error(
        `Failed to generate next response for ticket ${ticketId}:`,
        error.message,
      );
      throw new BadRequestException(
        `Failed to generate next response for ticket ${ticketId}: ${error.message}`,
      );
    }
  }
}
