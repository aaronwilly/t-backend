import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  ZendeskTicket,
  ZendeskTicketDocument,
  status_map,
} from 'src/zendesk-comments/schemas/zendesk-tickets.schema';
import { FilterTicketsDto } from './dto/filter-tickets.dto';
import { ZendeskApiService } from 'src/zendesk-api/zendesk-api.service';

@Injectable()
export class ZendeskTicketsService {
  private readonly logger = new Logger(ZendeskTicketsService.name);

  constructor(
    @InjectModel(ZendeskTicket.name, 'zendesk')
    private zendeskTicketModel: Model<ZendeskTicketDocument>,
    private readonly zendeskApiService: ZendeskApiService,
  ) {}

  async findOne(id: number) {
    const ticket = await this.zendeskTicketModel.findOne({
      id,
    });
    if (!ticket) {
      throw new NotFoundException(`Ticket with id ${id} not found`);
    }
    return ticket;
  }

  async findTicketsWithStatusFilter(filterDto: FilterTicketsDto) {
    const { include_statuses, ticket_ids, limit, skip } = filterDto;

    // Build the query to filter by statuses and/or ticket IDs
    const query: any = {};

    if (include_statuses && include_statuses.length > 0) {
      query.status = { $in: include_statuses };
    }

    if (ticket_ids && ticket_ids.length > 0) {
      query.id = { $in: ticket_ids };
    }

    const tickets = await this.zendeskTicketModel
      .find(query)
      .populate('requester_id', 'name email phone')
      .sort({ created_at: -1 })
      .skip(skip || 0)
      .limit(limit || 100)
      .lean();

    const totalCount = await this.zendeskTicketModel.countDocuments(query);

    return {
      tickets,
      totalCount,
      limit: limit || 100,
      skip: skip || 0,
      hasMore: (skip || 0) + (limit || 100) < totalCount,
    };
  }

  /**
   * Fetch ticket from Zendesk and update status in database
   * Only updates ticket ID and status, ignores user/reservation data
   * If error occurs fetching from Zendesk, assumes status 5 (new)
   * @param ticketId - Zendesk ticket ID
   * @returns Updated ticket
   */
  async fetchAndUpdateTicket(ticketId: number) {
    const DEFAULT_STATUS = 1; // Default to "solved" status if error occurs
    let ticketStatus = DEFAULT_STATUS;

    try {
      this.logger.log(`Fetching and updating ticket ${ticketId}`);

      // Fetch ticket details from Zendesk API
      const ticketResponse =
        await this.zendeskApiService.fetchZendeskTickets(ticketId);

      if (ticketResponse?.ticket) {
        ticketStatus =
          status_map?.[ticketResponse.ticket.status] ?? DEFAULT_STATUS;
      } else {
        this.logger.warn(
          `Ticket ${ticketId} not found in Zendesk API, using default status ${DEFAULT_STATUS}`,
        );
      }
    } catch (error) {
      // Check if this is a rate limit error
      const errorMessage = error.message || JSON.stringify(error);
      const isRateLimitError =
        errorMessage.includes(
          'Number of allowed API requests per minute exceeded',
        ) || errorMessage.includes('rate limit');

      if (isRateLimitError) {
        this.logger.error(
          `Rate limit exceeded for ticket ${ticketId}, throwing error to trigger retry`,
        );
        throw error; // Throw to allow retry with delay
      }

      // Check if this is a Bad Request Exception (ticket not found in Zendesk)
      const isBadRequestException = errorMessage.includes(
        'Bad Request Exception',
      );

      if (isBadRequestException) {
        ticketStatus = 0; // Set to closed for bad request errors
        this.logger.warn(
          `Bad Request Exception for ticket ${ticketId}, using status 0 (closed)`,
        );
      } else {
        // For all other errors, use default status and continue
        this.logger.warn(
          `Error fetching ticket ${ticketId} from Zendesk, using default status ${DEFAULT_STATUS}:`,
          error.message,
        );
      }
      // Continue with determined status instead of throwing
    }

    try {
      // Check if ticket exists in database
      const existingTicket = await this.zendeskTicketModel.findOne({
        id: ticketId,
      });

      if (existingTicket) {
        // Update only the status
        await this.zendeskTicketModel.updateOne(
          { id: ticketId },
          {
            status: ticketStatus,
          },
        );

        this.logger.log(
          `Updated ticket ${ticketId} with status ${ticketStatus}`,
        );

        // Return updated ticket
        return this.zendeskTicketModel.findOne({ id: ticketId });
      } else {
        // Create new ticket with just the status
        const newTicket = await this.zendeskTicketModel.create({
          id: ticketId,
          status: ticketStatus,
        });

        this.logger.log(
          `Created new ticket ${ticketId} with status ${ticketStatus}`,
        );

        return newTicket;
      }
    } catch (error) {
      this.logger.error(
        `Error updating ticket ${ticketId} in database, attempting simple update with status 5:`,
        error,
      );

      // Try a simple upsert operation with just status 5
      try {
        const result = await this.zendeskTicketModel.findOneAndUpdate(
          { id: ticketId },
          { $set: { id: ticketId, status: 5 } },
          { upsert: true, new: true },
        );

        this.logger.log(
          `Successfully updated/created ticket ${ticketId} with default status 5 after error recovery`,
        );

        return result;
      } catch (finalError) {
        this.logger.error(
          `Final attempt to update ticket ${ticketId} failed:`,
          finalError,
        );
        // Return a response object as last resort
        return {
          id: ticketId,
          status: 5,
          _note: 'All database operations failed, status not persisted',
        };
      }
    }
  }
}
