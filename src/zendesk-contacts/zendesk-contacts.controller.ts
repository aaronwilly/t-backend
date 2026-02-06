import {
  Controller,
  Post,
  Param,
  Get,
  Body,
  Patch,
  Delete,
  HttpStatus,
  ForbiddenException,
  Query,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { ZendeskContactsService } from './zendesk-contacts.service';
import { keys } from '../configs/keys';
import {
  AddContactDto,
  LinkContactToReservationDto,
  GetOrCreateUserByContactDto,
} from './dto/manage-reservation-contact.dto';

@ApiTags('Reservation Contacts')
@Controller('zendesk-contacts')
export class ZendeskContactsController {
  constructor(
    private readonly zendeskContactsService: ZendeskContactsService,
  ) {}

  /**
   * Process and extract contacts from reservation data
   * This endpoint takes a reservation ID and extracts all contacts (primary guest + additional guests)
   * and stores them in a single contact document with duplicate prevention
   */
  @Post('process-reservation/:reservationId')
  @ApiOperation({
    summary: 'Process reservation contacts',
    description:
      'Extracts and processes all contacts from reservation data including primary guest and additional guests',
  })
  @ApiParam({
    name: 'reservationId',
    description: 'Reservation ID',
    example: 'RES123456',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Contacts processed successfully',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid reservation ID',
  })
  processReservationContacts(@Param('reservationId') reservationId: string) {
    return this.zendeskContactsService.processReservationContacts(
      reservationId,
    );
  }

  /**
   * Get or create hyatus_user_id for a reservation
   * Returns existing user_id if not null, otherwise finds/creates based on contacts
   * Checks reservation phone, email, zendesk_user_id for existing matches
   * Creates new user and contacts if no match found
   */
  @Get('reservation-user/:reservationId')
  @ApiOperation({
    summary: 'Get or create Hyatus user ID for reservation',
    description:
      'Returns existing user_id or creates new one based on reservation contacts',
  })
  @ApiParam({
    name: 'reservationId',
    description: 'Reservation ID',
    example: 'RES123456',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Hyatus user ID retrieved or created',
  })
  getOrCreateHyatusUserIdForReservation(
    @Param('reservationId') reservationId: string,
  ) {
    return this.zendeskContactsService.getOrCreateHyatusUserIdForReservation(
      reservationId,
    );
  }

  /**
   * Get or create hyatus_user_id by contact information (email/phone/threadId)
   * Does not require a reservation - useful for creating users before they have a booking
   */
  @Post('user-by-contact')
  @ApiOperation({
    summary: 'Get or create Hyatus user ID by contact information',
    description:
      'Searches for existing user by email/phone/threadId or creates new user with contacts. Does not require a reservation.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Hyatus user ID retrieved or created',
    schema: {
      type: 'object',
      properties: {
        hyatus_user_id: { type: 'string', example: '12345' },
        created: { type: 'boolean', example: true },
        message: { type: 'string', example: 'Created new user: 12345' },
        contacts_created: {
          type: 'array',
          items: { type: 'object' },
        },
        zendesk_user_ids: {
          type: 'array',
          items: { type: 'string' },
          example: ['123456789'],
        },
        primary_zendesk_user_id: { type: 'string', example: '123456789' },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'At least one of email, phone, or threadId is required',
  })
  async getOrCreateUserByContact(
    @Body() dto: GetOrCreateUserByContactDto,
  ): Promise<{
    hyatus_user_id: string;
    created: boolean;
    message: string;
    contacts_created?: any[];
    zendesk_user_ids?: string[];
    primary_zendesk_user_id?: string;
  }> {
    // Check secret
    if (dto.secret !== keys.zendeskCommentSecret) {
      throw new ForbiddenException(
        "You don't have permission to access this resource",
      );
    }

    if (!dto.email && !dto.phone && !dto.threadId) {
      throw new Error('At least one of email, phone, or threadId is required');
    }

    return this.zendeskContactsService.getOrCreateUserByContact({
      email: dto.email,
      phone: dto.phone,
      threadId: dto.threadId,
      name: dto.name,
      sur_name: dto.sur_name,
    });
  }

  // ==================== RESERVATION CONTACT MANAGEMENT ENDPOINTS ====================

  /**
   * Get all contacts for a reservation
   */
  @Get('reservations/:reservationId/contacts')
  @ApiOperation({
    summary: 'Get all contacts for a reservation',
    description:
      'Returns all contacts linked to a reservation with their roles and primary status',
  })
  @ApiParam({
    name: 'reservationId',
    description: 'Reservation ID',
    example: 'RES123456',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'List of contacts' })
  async getReservationContacts(@Param('reservationId') reservationId: string) {
    return this.zendeskContactsService.getReservationContacts(reservationId);
  }

  /**
   * Get the primary Zendesk user ID for a reservation
   * Uses fallback logic (when type is not specified):
   * 1. Email marked as primary (is_primary_email)
   * 2. Phone marked as primary (is_primary_phone)
   * 3. Thread marked as primary (is_primary_thread)
   * 4. Any email associated with reservation
   * 5. Any phone associated with reservation
   * 6. Any thread associated with reservation
   *
   * When type query parameter is provided:
   * - type=email: Returns primary email only
   * - type=phone: Returns primary phone only
   * - type=thread: Returns primary thread only
   */
  @Get('reservations/:reservationId/primary-zendesk-user')
  @ApiOperation({
    summary: 'Get primary and secondary Zendesk user IDs for reservation',
    description:
      'Returns the primary Zendesk user ID. If type query param is specified, returns primary contact of that type (email/phone/thread). Otherwise uses fallback logic: primary email > primary phone > primary thread > any email > any phone > any thread. Also returns all unique secondary Zendesk user IDs related to the reservation',
  })
  @ApiParam({
    name: 'reservationId',
    description: 'Reservation ID',
    example: 'RES123456',
  })
  @ApiQuery({
    name: 'type',
    required: false,
    enum: ['email', 'phone', 'thread'],
    description:
      'Optional. Filter by specific contact type. If not provided, uses fallback logic.',
    example: 'email',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Primary and secondary Zendesk user IDs retrieved',
    schema: {
      type: 'object',
      properties: {
        zendesk_user_id: { type: 'string', nullable: true },
        source: {
          type: 'string',
          enum: [
            'primary_email',
            'primary_phone',
            'primary_thread',
            'email',
            'phone',
            'thread',
            'none',
          ],
        },
        contact_id: { type: 'number' },
        contact_value: { type: 'string' },
        secondary_zendesk_user_ids: {
          type: 'array',
          items: { type: 'string' },
          description:
            'All unique non-primary Zendesk user IDs related to the reservation',
          example: ['987654321', '123456780'],
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'No contacts found for reservation',
  })
  async getPrimaryZendeskUserId(
    @Param('reservationId') reservationId: string,
    @Query('type') type?: 'email' | 'phone' | 'thread',
  ) {
    return this.zendeskContactsService.getPrimaryZendeskUserIdForReservation(
      reservationId,
      type,
    );
  }

  /**
   * Add or link a contact to a reservation
   * Handles both creating new contacts and linking existing ones
   */
  @Post('reservations/:reservationId/contacts')
  @ApiOperation({
    summary: 'Add or link contact to reservation',
    description:
      'Creates a new contact OR links existing contact (via contact_id). Can set as primary in same request.',
  })
  @ApiParam({
    name: 'reservationId',
    description: 'Reservation ID',
    example: 'RES123456',
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Contact added/linked successfully',
  })
  async addOrLinkContact(
    @Param('reservationId') reservationId: string,
    @Body() dto: AddContactDto & LinkContactToReservationDto,
  ) {
    // If contact_id is provided, link existing contact
    if (dto.contact_id) {
      await this.zendeskContactsService.linkContactToReservation(
        reservationId,
        dto.contact_id,
        dto.role,
        dto.is_primary_phone,
        dto.is_primary_email,
      );
      return {
        message: 'Contact linked successfully',
        contact_id: dto.contact_id,
      };
    }

    // Otherwise, create new contact and link
    return this.zendeskContactsService.addAndLinkContact(
      reservationId,
      {
        type: dto.type,
        value: dto.value,
        hyatus_user_id: dto.hyatus_user_id,
        name: dto.name,
        contact_type: dto.contact_type,
        source_id: dto.source_id,
        source_data: dto.source_data,
      },
      {
        role: dto.role,
        is_primary_phone: dto.is_primary_phone,
        is_primary_email: dto.is_primary_email,
      },
    );
  }

  /**
   * Update contact link settings (role, primary flags)
   */
  @Patch('reservations/:reservationId/contacts/:contactId')
  @ApiOperation({
    summary: 'Update contact settings for reservation',
    description: 'Update role or set as primary phone/email',
  })
  @ApiParam({ name: 'reservationId', description: 'Reservation ID' })
  @ApiParam({ name: 'contactId', description: 'Contact ID', type: Number })
  @ApiResponse({ status: HttpStatus.OK, description: 'Contact updated' })
  async updateReservationContact(
    @Param('reservationId') reservationId: string,
    @Param('contactId') contactId: number,
    @Body() dto: Partial<LinkContactToReservationDto>,
  ) {
    // If setting as primary, use setPrimaryContact for proper handling
    if (dto.is_primary_phone) {
      await this.zendeskContactsService.setPrimaryContact(
        reservationId,
        contactId,
        'phone',
      );
    }
    if (dto.is_primary_email) {
      await this.zendeskContactsService.setPrimaryContact(
        reservationId,
        contactId,
        'email',
      );
    }

    return { message: 'Contact settings updated successfully' };
  }

  /**
   * Remove contact from reservation
   */
  @Delete('reservations/:reservationId/contacts/:contactId')
  @ApiOperation({
    summary: 'Remove contact from reservation',
    description: 'Unlinks contact from reservation (contact not deleted)',
  })
  @ApiParam({ name: 'reservationId', description: 'Reservation ID' })
  @ApiParam({ name: 'contactId', description: 'Contact ID', type: Number })
  @ApiResponse({ status: HttpStatus.OK, description: 'Contact removed' })
  async removeContactFromReservation(
    @Param('reservationId') reservationId: string,
    @Param('contactId') contactId: number,
  ) {
    await this.zendeskContactsService.unlinkContactFromReservation(
      reservationId,
      contactId,
    );
    return { message: 'Contact removed successfully' };
  }
  /** get all contacts from user_id */
  @Get('user/:userId/contacts')
  @ApiOperation({
    summary: 'Get all contacts from user_id',
    description: 'Returns all contacts linked to a user_id',
  })
  @ApiParam({ name: 'userId', description: 'User ID', type: Number })
  @ApiResponse({ status: HttpStatus.OK, description: 'List of contacts' })
  async getContactsByUserId(@Param('userId') userId: number) {
    return this.zendeskContactsService.getContactsByUserId(userId);
  }

  /**
   * Get the Forewarn background check for a given reservation
   */
  @Get('reservation/:reservationId/forewarn-background')
  @ApiOperation({
    summary: 'Get Forewarn background check by reservation ID',
    description:
      'Fetches the Forewarn background check data using the provided reservation ID',
  })
  @ApiParam({
    name: 'reservationId',
    description: 'Reservation ID',
    example: 'RES123456',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Forewarn background check data returned',
  })
  async getForewarnBackgroundByReservationId(
    @Param('reservationId') reservationId: string,
  ) {
    return this.zendeskContactsService.getForewarnBackgroundByReservationId(
      reservationId,
    );
  }

  /**
   * Get the Forewarn background check for a given user ID
   */
  @Get('user/:userId/forewarn-background')
  @ApiOperation({
    summary: 'Get Forewarn background check by user ID',
    description:
      'Fetches the Forewarn background check data using the provided user ID',
  })
  @ApiParam({
    name: 'userId',
    description: 'User ID',
    example: '123',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Forewarn background check data returned',
  })
  async getForewarnBackgroundByUserId(@Param('userId') userId: number) {
    return this.zendeskContactsService.getForewarnBackgroundByUserId(userId);
  }
}
