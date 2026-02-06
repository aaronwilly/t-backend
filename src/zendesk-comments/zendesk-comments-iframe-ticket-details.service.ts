import {
  Injectable,
  NotFoundException,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ZendeskCommentsAiSummaryService } from './zendesk-comments-ai-summary.service';
import { ZendeskCommentsUpdateService } from './zendesk-comments-update.service';
import {
  ZendeskTicket,
  ZendeskTicketDocument,
} from './schemas/zendesk-tickets.schema';

@Injectable()
export class ZendeskCommentsIframeTicketDetailsService {
  constructor(
    private readonly aiSummaryService: ZendeskCommentsAiSummaryService,
    @InjectModel(ZendeskTicket.name, 'zendesk')
    private zendeskTicketModel: Model<ZendeskTicketDocument>,
    @Inject(forwardRef(() => ZendeskCommentsUpdateService))
    private readonly zendeskCommentsUpdateService: ZendeskCommentsUpdateService,
  ) {}

  async getTicketDetails(ticketId: number) {
    const ticket = await this.zendeskTicketModel
      .findOne({ id: ticketId })
      .select(
        'id reservation_id requester_name requester_email requester_phone hyatus_user_id',
      )
      .lean();

    if (!ticket) {
      throw new NotFoundException(`Ticket with ID ${ticketId} not found`);
    }

    return ticket;
  }

  async updateReservationId(ticketId: number, reservationId: number) {
    // Find the ticket first to make sure it exists
    const ticket = await this.zendeskTicketModel.findOne({ id: ticketId });

    if (!ticket) {
      throw new NotFoundException(`Ticket with ID ${ticketId} not found`);
    }

    // Update the reservation_id and set manual_reservation_override flag
    const updatedTicket = await this.zendeskTicketModel.updateOne(
      { id: ticketId },
      {
        reservation_id: reservationId,
        manual_reservation_override: true,
        updated_at: new Date(),
      },
    );

    if (updatedTicket.modifiedCount === 0) {
      throw new NotFoundException(
        `Failed to update ticket with ID ${ticketId}`,
      );
    }

    // Map ticket contacts to reservation with secondary_mapping=true
    try {
      const mappingResult =
        await this.zendeskCommentsUpdateService.mapTicketContactsToReservation(
          ticketId,
          reservationId.toString(),
        );
      console.log(`Manual Classification - ${mappingResult.message}`);
    } catch (mappingError) {
      console.error(
        `Failed to map ticket contacts for manually classified ticket ${ticketId}:`,
        mappingError,
      );
      // Don't fail the classification if contact mapping fails
    }

    // Return the updated ticket
    const result = await this.zendeskTicketModel.findOne({ id: ticketId });

    return {
      success: true,
      message: `Successfully updated reservation ID for ticket ${ticketId}`,
      ticket: {
        id: result.id,
        reservation_id: result.reservation_id,
        manual_reservation_override: result.manual_reservation_override,
        updated_at: result.updated_at,
      },
    };
  }

  async clearManualReservationOverride(ticketId: number) {
    // Find the ticket first to make sure it exists
    const ticket = await this.zendeskTicketModel.findOne({ id: ticketId });

    if (!ticket) {
      throw new NotFoundException(`Ticket with ID ${ticketId} not found`);
    }

    // Clear the manual_reservation_override flag
    const updatedTicket = await this.zendeskTicketModel.updateOne(
      { id: ticketId },
      {
        manual_reservation_override: false,
        updated_at: new Date(),
      },
    );

    if (updatedTicket.modifiedCount === 0) {
      throw new NotFoundException(
        `Failed to update ticket with ID ${ticketId}`,
      );
    }

    // Return the updated ticket
    const result = await this.zendeskTicketModel.findOne({ id: ticketId });

    return {
      success: true,
      message: `Successfully cleared manual reservation override for ticket ${ticketId}. Automatic classification will now resume.`,
      ticket: {
        id: result.id,
        reservation_id: result.reservation_id,
        manual_reservation_override: result.manual_reservation_override,
        updated_at: result.updated_at,
      },
    };
  }
}
