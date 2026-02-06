import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Body,
} from '@nestjs/common';
import { IsNumber, IsPositive } from 'class-validator';
import { ZendeskCommentsIframeTicketDetailsService } from './zendesk-comments-iframe-ticket-details.service';

export class UpdateReservationIdDto {
  @IsNumber()
  @IsPositive()
  reservation_id: number;
}

@Controller('zendesk-comments-iframe-ticket-details')
export class ZendeskCommentsIframeTicketDetailsController {
  constructor(
    private readonly iframeTicketDetailsService: ZendeskCommentsIframeTicketDetailsService,
  ) {}

  @Get(':ticketId')
  async getTicketDetails(@Param('ticketId', ParseIntPipe) ticketId: number) {
    return await this.iframeTicketDetailsService.getTicketDetails(ticketId);
  }

  /**
   * Update the reservation ID for a specific ticket
   * @param ticketId - The Zendesk ticket ID
   * @param updateReservationIdDto - DTO containing the new reservation ID
   * @returns Success response with updated ticket information
   *
   * Example usage:
   * PATCH /zendesk-comments-iframe-ticket-details/123456/reservation
   * Body: { "reservation_id": 789012 }
   */
  @Patch(':ticketId/reservation')
  async updateReservationId(
    @Param('ticketId', ParseIntPipe) ticketId: number,
    @Body() updateReservationIdDto: UpdateReservationIdDto,
  ) {
    return await this.iframeTicketDetailsService.updateReservationId(
      ticketId,
      updateReservationIdDto.reservation_id,
    );
  }

  @Patch(':ticketId/reservation/clear-override')
  async clearManualReservationOverride(
    @Param('ticketId', ParseIntPipe) ticketId: number,
  ) {
    return await this.iframeTicketDetailsService.clearManualReservationOverride(
      ticketId,
    );
  }
}
