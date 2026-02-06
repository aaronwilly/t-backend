import {
  Controller,
  ForbiddenException,
  Get,
  Param,
  Query,
  HttpStatus,
  Post,
  Body,
  Put,
} from '@nestjs/common';
import { ZendeskTicketsService } from './zendesk-tickets.service';
import { GetZendeskTicketDto } from './dto/get-zendesk-ticket.dto';
import { FilterTicketsDto } from './dto/filter-tickets.dto';
import { ZendeskWebhookDto } from './dto/zendesk-webhook.dto';
import { UpdateTicketDto } from './dto/update-ticket.dto';
import { keys } from 'src/configs/keys';
import { ApiResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

@ApiTags('Zendesk Tickets')
@Controller('zendesk-tickets')
export class ZendeskTicketsController {
  constructor(private readonly zendeskTicketsService: ZendeskTicketsService) {}

  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Get tickets filtered by status and/or ticket IDs',
  })
  @ApiOperation({ summary: 'Get tickets with status filter' })
  @Get()
  async getTicketsWithStatusFilter(@Query() filterDto: FilterTicketsDto) {
    // If secret does not match, return 403 Forbidden
    if (filterDto.secret !== keys.zendeskCommentSecret) {
      throw new ForbiddenException(
        "You don't have permission to access this resource",
      );
    }

    return this.zendeskTicketsService.findTicketsWithStatusFilter(filterDto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single ticket by ID' })
  findOne(@Param('id') id: string, @Query() query: GetZendeskTicketDto) {
    // If secret does not match, return 403 Forbidden
    if (query.secret !== keys.zendeskCommentSecret) {
      throw new ForbiddenException(
        "You don't have permission to access this resource",
      );
    }

    return this.zendeskTicketsService.findOne(+id);
  }

  @Post('webhook')
  @ApiOperation({
    summary: 'Zendesk webhook to receive ticket status changes',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Ticket updated successfully from webhook',
  })
  async handleWebhook(@Body() webhookData: ZendeskWebhookDto) {
    // Extract ticket ID from the webhook detail
    const ticketId = parseInt(webhookData.detail.id, 10);

    if (isNaN(ticketId)) {
      throw new ForbiddenException('Invalid ticket ID in webhook payload');
    }

    // Fetch and update the ticket
    return this.zendeskTicketsService.fetchAndUpdateTicket(ticketId);
  }

  @Put(':id/update')
  @ApiOperation({
    summary: 'Manually update a ticket by fetching from Zendesk',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Ticket updated successfully',
  })
  async updateTicket(@Param('id') id: string) {
    const ticketId = parseInt(id, 10);

    if (isNaN(ticketId)) {
      throw new ForbiddenException('Invalid ticket ID');
    }

    return this.zendeskTicketsService.fetchAndUpdateTicket(ticketId);
  }
}
