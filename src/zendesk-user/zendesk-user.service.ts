import { Injectable, Logger, Inject, forwardRef } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  ZendeskUser,
  ZendeskUserDocument,
} from './schemas/zendesk-users.schema';
import { ZendeskUser as ZendeskUserTypes } from 'src/zendesk-api/types/zendesk-user';
import { Model } from 'mongoose';
import { ZendeskApiService } from 'src/zendesk-api/zendesk-api.service';
import {
  Contact,
  ContactDocument,
} from '../zendesk-contacts/schemas/contact.schema';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  Log,
  LogDocument,
  LogTypes,
  LogStatus,
} from '../pms/schemas/logs.schema';
import { generateShortPid } from '../utils/random';
import {
  ZendeskComment,
  ZendeskCommentDocument,
} from '../zendesk-comments/schemas/zendesk-comments.schema';
import {
  ZendeskTicket,
  ZendeskTicketDocument,
} from '../zendesk-comments/schemas/zendesk-tickets.schema';
import { ZendeskCommentsUpdateService } from '../zendesk-comments/zendesk-comments-update.service';
import { isValidEmail, isValidPhone } from '../utils/contact-validation';

@Injectable()
export class ZendeskUserService {
  private readonly logger = new Logger(ZendeskUserService.name);

  constructor(
    @InjectModel(ZendeskUser.name, 'zendesk')
    private zendeskUserModel: Model<ZendeskUserDocument>,
    @InjectModel(Contact.name, 'zendesk')
    private contactModel: Model<ContactDocument>,
    @InjectModel(Log.name, 'listings')
    private logModel: Model<LogDocument>,
    @InjectModel(ZendeskComment.name, 'zendesk')
    private zendeskCommentModel: Model<ZendeskCommentDocument>,
    @InjectModel(ZendeskTicket.name, 'zendesk')
    private zendeskTicketModel: Model<ZendeskTicketDocument>,
    private zendeskApiService: ZendeskApiService,
    @InjectDataSource() private dataSource: DataSource,
    @Inject(forwardRef(() => ZendeskCommentsUpdateService))
    private zendeskCommentsUpdateService: ZendeskCommentsUpdateService,
  ) {}

  async fetchAndUpdateUser(id: number) {
    // Fetch the user from Zendesk API
    const response = await this.zendeskApiService.fetchZendeskUsers(id);
    // Insert/Update the user to the database
    const saveUser = await this.addOrUpdateUser(response.user);
    // Process Zendesk user identities only for end-users with restricted_agent and requested ticket_restriction
    // Skip Hyatus placeholder users (Hyatus Stays or names containing "Hyatus")
    if (
      response.user.role === 'end-user' &&
      response.user.restricted_agent === true &&
      response.user.ticket_restriction === 'requested' && 
      response.user.name &&
      !response.user.name.includes('Hyatus')
    ) {
      await this.processZendeskUserIdentities(response.user.id);
      this.logger.log(
        `Processed Zendesk user identities for end-user: ${response.user.id}`,
      );
    } else {
      this.logger.log(
        `Skipped processing Zendesk user identities for non-end-user (role: ${response.user.role}): ${response.user.id}`,
      );
    }

    return saveUser;
  }

  async addOrUpdateUser(zendeskUserData: ZendeskUserTypes) {
    // Upsert the user
    const response = await this.zendeskUserModel.findOneAndUpdate(
      {
        id: zendeskUserData.id,
      },
      zendeskUserData,
      {
        upsert: true,
        new: true,
      },
    );

    // Process Zendesk user identities only for end-users with restricted_agent and requested ticket_restriction
    if (
      zendeskUserData.role === 'end-user' &&
      zendeskUserData.restricted_agent === true &&
      zendeskUserData.ticket_restriction === 'requested'
    ) {
      await this.processZendeskUserIdentities(zendeskUserData.id);
      this.logger.log(
        `Processed Zendesk user identities for end-user: ${zendeskUserData.id}`,
      );
    } else {
      this.logger.log(
        `Skipped processing Zendesk user identities for non-end-user (role: ${zendeskUserData.role}): ${zendeskUserData.id}`,
      );
    }

    return response;
  }

  /**
   * Processes Zendesk user identities and links them with MySQL contacts table
   *
   * This function:
   * 1. Fetches all identities for the Zendesk user
   * 2. Extracts primary email and phone from identities
   * 3. Searches for existing contacts with matching email/phone
   * 4. Updates existing contacts with zendesk_user_id and primary_zendesk_user_id
   * 5. Creates new contacts if no matches found
   * 6. Updates reservation_contacts mapping if reservation ID is provided
   *
   * @param zendeskUserId - The Zendesk user ID to process
   * @param reservationId - Optional reservation ID to link contacts with
   * @returns Promise with processing results
   */
  async processZendeskUserIdentities(
    zendeskUserId: number,
    reservationId?: string,
  ): Promise<{
    processed: boolean;
    message: string;
    contacts_updated?: number;
    contacts_created?: number;
    pid?: string;
    hyatus_user_id?: number;
  }> {
    const pid = generateShortPid();

    try {
      this.logger.log(
        `Processing Zendesk user identities for user ID: ${zendeskUserId} [PID: ${pid}]`,
      );

      // Fetch all identities for this Zendesk user
      const identitiesResponse =
        await this.zendeskApiService.fetchZendeskUserIdentities(zendeskUserId);

      if (!identitiesResponse?.identities?.length) {
        this.logger.warn(
          `No identities found for Zendesk user ID: ${zendeskUserId}`,
        );
        return {
          processed: false,
          message: `No identities found for Zendesk user ID ${zendeskUserId}`,
          pid,
        };
      }

      // Extract primary email and phone from identities
      let primaryEmail: string | undefined;
      let primaryPhone: string | undefined;
      const allEmails: string[] = [];
      const allPhones: string[] = [];

      for (const identity of identitiesResponse.identities) {
        if (identity.type === 'email' && identity.value) {
          const emailValue = identity.value.toLowerCase();
          // Only add valid emails
          if (isValidEmail(emailValue)) {
            allEmails.push(emailValue);
            if (identity.primary) {
              primaryEmail = emailValue;
            }
          }
        } else if (identity.type === 'phone_number' && identity.value) {
          // Only add valid phones
          if (isValidPhone(identity.value)) {
            allPhones.push(identity.value);
            if (identity.primary) {
              primaryPhone = identity.value;
            }
          }
        }
      }

      // Use first valid email/phone if no primary found
      if (!primaryEmail && allEmails.length > 0) {
        primaryEmail = allEmails[0];
      }
      if (!primaryPhone && allPhones.length > 0) {
        primaryPhone = allPhones[0];
      }

      if (!primaryEmail && !primaryPhone) {
        this.logger.warn(
          `No valid email or phone identities found for Zendesk user ID: ${zendeskUserId}`,
        );
        return {
          processed: false,
          message: `No valid email or phone identities found for Zendesk user ID ${zendeskUserId}`,
          pid,
        };
      }

      // Search for existing contacts with matching email or phone (check ALL emails and phones)
      const searchConditions = [];
      const searchParams = [];

      // Add all emails to search
      for (const email of allEmails) {
        searchConditions.push('value = ?');
        searchParams.push(email);
      }

      // Add all phones to search
      for (const phone of allPhones) {
        searchConditions.push('value = ?');
        searchParams.push(phone);
      }

      let existingContacts = [];

      if (searchConditions.length > 0) {
        const existingContactsQuery = `
          SELECT * FROM contacts 
          WHERE (${searchConditions.join(' OR ')})
          AND hyatus_user_id IS NOT NULL
          LIMIT 10
        `;

        existingContacts = await this.dataSource.query(
          existingContactsQuery,
          searchParams,
        );
      }

      let hyatusUserId: number | undefined;
      let contactsUpdated = 0;
      let contactsCreated = 0;

      if (existingContacts.length > 0) {
        // Use the hyatus_user_id from the first existing contact
        hyatusUserId = parseInt(existingContacts[0].hyatus_user_id);

        // Build a set of existing contact values for quick lookup
        const existingContactValues = new Set(
          existingContacts.map((c) => c.value.toLowerCase()),
        );

        // Update all existing contacts with zendesk_user_id
        for (const contact of existingContacts) {
          let currentZendeskUserIds: string[] = [];

          // Handle both array and plain number/string formats
          if (contact.zendesk_user_ids) {
            if (typeof contact.zendesk_user_ids === 'string') {
              try {
                const parsed = JSON.parse(contact.zendesk_user_ids);
                currentZendeskUserIds = Array.isArray(parsed)
                  ? parsed.map((id: any) => id.toString())
                  : [parsed.toString()];
              } catch {
                // If parsing fails, treat as plain value
                currentZendeskUserIds = [contact.zendesk_user_ids.toString()];
              }
            } else if (Array.isArray(contact.zendesk_user_ids)) {
              currentZendeskUserIds = contact.zendesk_user_ids.map((id: any) =>
                id.toString(),
              );
            } else {
              // Plain value
              currentZendeskUserIds = [contact.zendesk_user_ids.toString()];
            }
          }

          const zendeskUserIdStr = zendeskUserId.toString();
          if (!currentZendeskUserIds.includes(zendeskUserIdStr)) {
            currentZendeskUserIds.push(zendeskUserIdStr);

            const updateQuery = `
              UPDATE contacts 
              SET 
                zendesk_user_ids = ?,
                primary_zendesk_user_id = ?
              WHERE id = ?
            `;

            await this.dataSource.query(updateQuery, [
              JSON.stringify(currentZendeskUserIds),
              zendeskUserId.toString(),
              contact.id,
            ]);

            contactsUpdated++;
          }
        }

        this.logger.log(
          `Updated ${contactsUpdated} existing contacts with Zendesk user ID ${zendeskUserId}`,
        );

        // Create contacts for emails that don't exist yet
        for (const email of allEmails) {
          if (!existingContactValues.has(email.toLowerCase())) {
            await this.createContact(
              zendeskUserId,
              'email',
              email,
              hyatusUserId,
            );
            contactsCreated++;
          }
        }

        // Create contacts for phones that don't exist yet
        for (const phone of allPhones) {
          if (!existingContactValues.has(phone.toLowerCase())) {
            await this.createContact(
              zendeskUserId,
              'phone',
              phone,
              hyatusUserId,
            );
            contactsCreated++;
          }
        }

        if (contactsCreated > 0) {
          this.logger.log(
            `Created ${contactsCreated} new contacts for existing user ${hyatusUserId} and Zendesk user ID ${zendeskUserId}`,
          );
        }

        // Reclassify tickets for all existing contacts
        for (const contact of existingContacts) {
          const email = contact.type === 'email' ? contact.value : undefined;
          const phone = contact.type === 'phone' ? contact.value : undefined;
          if (email || phone) {
            await this.zendeskCommentsUpdateService.reclassifyNewReservation(
              email,
              phone,
            );
          }
        }
      } else {
        // Check if we should use an existing user based on reservation or zendesk sharing
        const existingUserId = await this.findExistingUserByContactSharing(
          primaryEmail,
          primaryPhone,
          zendeskUserId,
        );

        if (existingUserId) {
          hyatusUserId = existingUserId;
          this.logger.log(
            `Found existing user ${hyatusUserId} through contact sharing for Zendesk user ID ${zendeskUserId}`,
          );
        } else {
          // Create new user in MySQL users table
          const newUser = await this.createNewHyatusUser(zendeskUserId, pid);
          hyatusUserId = newUser.user_id;
          this.logger.log(
            `Created new user ${hyatusUserId} for Zendesk user ID ${zendeskUserId}`,
          );
        }

        // Create contacts for ALL emails
        for (const email of allEmails) {
          await this.createContact(zendeskUserId, 'email', email, hyatusUserId);
          contactsCreated++;
        }

        // Create contacts for ALL phones
        for (const phone of allPhones) {
          await this.createContact(zendeskUserId, 'phone', phone, hyatusUserId);
          contactsCreated++;
        }

        this.logger.log(
          `Created ${contactsCreated} contacts for user ${hyatusUserId} and Zendesk user ID ${zendeskUserId}`,
        );
      }

      // Link contacts with reservation if reservation ID is provided
      if (reservationId && hyatusUserId) {
        await this.linkContactsWithReservation(
          reservationId,
          hyatusUserId,
          primaryEmail,
          primaryPhone,
        );
      }

      // Reclassify tickets for newly created contacts
      if (contactsCreated > 0 && (primaryEmail || primaryPhone)) {
        await this.zendeskCommentsUpdateService.reclassifyNewReservation(
          primaryEmail,
          primaryPhone,
        );
      }

      return {
        processed: true,
        message: `Successfully processed Zendesk user ID ${zendeskUserId}`,
        contacts_updated: contactsUpdated,
        contacts_created: contactsCreated,
        pid,
        hyatus_user_id: hyatusUserId,
      };
    } catch (error) {
      this.logger.error(
        `Failed to process Zendesk user identities for user ${zendeskUserId}:`,
        error,
      );
      throw error;
    }
  }

  /**
   * Link contacts with a reservation and ensure all contacts share the same hyatus_user_id
   */
  private async linkContactsWithReservation(
    reservationId: string,
    hyatusUserId: number,
    primaryEmail?: string,
    primaryPhone?: string,
  ): Promise<void> {
    try {
      // Get all contacts for this hyatus_user_id that match the email/phone
      const contactSearchConditions = [];
      const contactSearchParams = [];

      // Validate and add email if valid
      if (primaryEmail && isValidEmail(primaryEmail)) {
        contactSearchConditions.push(`(type = 'email' AND value = ?)`);
        contactSearchParams.push(primaryEmail);
      }

      // Validate and add phone if valid
      if (primaryPhone && isValidPhone(primaryPhone)) {
        contactSearchConditions.push(`(type = 'phone' AND value = ?)`);
        contactSearchParams.push(primaryPhone);
      }

      if (contactSearchConditions.length === 0) {
        return;
      }

      const contactsQuery = `
        SELECT id, type FROM contacts 
        WHERE (${contactSearchConditions.join(' OR ')})
        AND hyatus_user_id = ?
      `;

      const contacts = await this.dataSource.query(contactsQuery, [
        ...contactSearchParams,
        hyatusUserId.toString(),
      ]);

      // Link each contact with the reservation
      for (const contact of contacts) {
        await this.linkContactWithReservation(
          reservationId,
          contact.id,
          'zendesk_ticket',
          contact.type === 'phone',
          contact.type === 'email',
        );
      }

      // Ensure all contacts mapped to this reservation share the same hyatus_user_id
      await this.ensureReservationContactsShareUser(
        reservationId,
        hyatusUserId,
      );

      this.logger.log(
        `Linked ${contacts.length} contacts with reservation ${reservationId} for user ${hyatusUserId}`,
      );
    } catch (error) {
      this.logger.error(
        `Error linking contacts with reservation ${reservationId}:`,
        error,
      );
      throw error;
    }
  }

  /**
   * Ensure all contacts mapped to a reservation share the same hyatus_user_id
   */
  private async ensureReservationContactsShareUser(
    reservationId: string,
    hyatusUserId: number,
  ): Promise<void> {
    try {
      // Get all contact IDs linked to this reservation
      const reservationContactsQuery = `
        SELECT contact_id FROM reservation_contacts 
        WHERE reservation_id = ?
      `;

      const reservationContacts = await this.dataSource.query(
        reservationContactsQuery,
        [reservationId],
      );

      // Update all contacts to have the same hyatus_user_id
      for (const rc of reservationContacts) {
        const updateContactQuery = `
          UPDATE contacts 
          SET hyatus_user_id = ? 
          WHERE id = ? AND (hyatus_user_id IS NULL OR hyatus_user_id != ?)
        `;

        await this.dataSource.query(updateContactQuery, [
          hyatusUserId.toString(),
          rc.contact_id,
          hyatusUserId.toString(),
        ]);
      }

      this.logger.log(
        `Ensured all contacts for reservation ${reservationId} share user ${hyatusUserId}`,
      );
    } catch (error) {
      this.logger.error(
        `Error ensuring reservation contacts share user for reservation ${reservationId}:`,
        error,
      );
      throw error;
    }
  }

  /**
   * Link a contact with a reservation in the reservation_contacts table
   */
  private async linkContactWithReservation(
    reservationId: string,
    contactId: number,
    role: string = 'zendesk_ticket',
    isPrimaryPhone: boolean = false,
    isPrimaryEmail: boolean = false,
    secondaryMapping: boolean = false,
  ): Promise<void> {
    try {
      // Check if the link already exists
      const existingLinkQuery = `
        SELECT * FROM reservation_contacts 
        WHERE reservation_id = ? AND contact_id = ?
        LIMIT 1
      `;

      const existingLinks = await this.dataSource.query(existingLinkQuery, [
        reservationId,
        contactId,
      ]);

      if (existingLinks.length > 0) {
        // Update existing link if needed
        const existingLink = existingLinks[0];
        const needsUpdate =
          (isPrimaryPhone && !existingLink.is_primary_phone) ||
          (isPrimaryEmail && !existingLink.is_primary_email) ||
          role !== existingLink.role ||
          (secondaryMapping && !existingLink.secondary_mapping);

        if (needsUpdate) {
          const updateQuery = `
            UPDATE reservation_contacts 
            SET 
              role = ?,
              is_primary_phone = ?,
              is_primary_email = ?,
              secondary_mapping = ?,
              linked_at = CURRENT_TIMESTAMP
            WHERE reservation_id = ? AND contact_id = ?
          `;

          await this.dataSource.query(updateQuery, [
            role,
            isPrimaryPhone ? 1 : 0,
            isPrimaryEmail ? 1 : 0,
            secondaryMapping ? 1 : 0,
            reservationId,
            contactId,
          ]);

          this.logger.log(
            `Updated link between reservation ${reservationId} and contact ${contactId}`,
          );
        }
        return;
      }

      // Create the link
      const insertLinkQuery = `
        INSERT INTO reservation_contacts (reservation_id, contact_id, role, is_primary_phone, is_primary_email, secondary_mapping, linked_at)
        VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      `;

      await this.dataSource.query(insertLinkQuery, [
        reservationId,
        contactId,
        role,
        isPrimaryPhone ? 1 : 0,
        isPrimaryEmail ? 1 : 0,
        secondaryMapping ? 1 : 0,
      ]);

      this.logger.log(
        `Successfully linked reservation ${reservationId} with contact ${contactId} (secondary_mapping: ${secondaryMapping})`,
      );
    } catch (error) {
      this.logger.error(
        `Error linking reservation ${reservationId} with contact ${contactId}:`,
        error,
      );
      throw error;
    }
  }

  /**
   * Find existing user by checking if contact shares reservation ID or zendesk user ID
   * with contacts that already have a user ID
   */
  private async findExistingUserByContactSharing(
    email?: string,
    phone?: string,
    zendeskUserId?: number,
  ): Promise<number | null> {
    try {
      const searchQueries = [];
      const searchParams = [];

      // Check for contacts that share the same email/phone and have a hyatus_user_id
      // Validate email before searching
      if (email && isValidEmail(email)) {
        searchQueries.push(
          `(type = 'email' AND value = ? AND hyatus_user_id IS NOT NULL)`,
        );
        searchParams.push(email);
      }

      // Validate phone before searching
      if (phone && isValidPhone(phone)) {
        searchQueries.push(
          `(type = 'phone' AND value = ? AND hyatus_user_id IS NOT NULL)`,
        );
        searchParams.push(phone);
      }

      // Check for contacts that share the same zendesk user ID and have a hyatus_user_id
      if (zendeskUserId) {
        searchQueries.push(
          `(JSON_CONTAINS(zendesk_user_ids, ?, '$') OR primary_zendesk_user_id = ?) AND hyatus_user_id IS NOT NULL`,
        );
        searchParams.push(
          JSON.stringify(zendeskUserId.toString()),
          zendeskUserId.toString(),
        );
      }

      if (searchQueries.length === 0) {
        return null;
      }

      const query = `
        SELECT hyatus_user_id 
        FROM contacts 
        WHERE (${searchQueries.join(' OR ')})
        LIMIT 1
      `;

      const results = await this.dataSource.query(query, searchParams);

      if (results.length > 0 && results[0].hyatus_user_id) {
        return parseInt(results[0].hyatus_user_id);
      }

      return null;
    } catch (error) {
      this.logger.error(
        `Error finding existing user by contact sharing - email: ${email}, phone: ${phone}, zendeskUserId: ${zendeskUserId}:`,
        error,
      );
      return null;
    }
  }

  /**
   * Creates a new contact in the MySQL contacts table
   */
  private async createContact(
    zendeskUserId: number,
    type: 'email' | 'phone',
    value: string,
    hyatusUserId: number,
  ): Promise<void> {
    // Validate contact value based on type
    const isValid =
      type === 'email' ? isValidEmail(value) : isValidPhone(value);

    if (!isValid) {
      this.logger.warn(
        `Skipping creation of invalid contact: ${type} - "${value}" for Zendesk user ${zendeskUserId}`,
      );
      return;
    }

    const insertQuery = `
      INSERT INTO contacts (
        type, value, hyatus_user_id, zendesk_user_ids, primary_zendesk_user_id,
        name, contact_type, source_id, source_data
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    await this.dataSource.query(insertQuery, [
      type,
      value,
      hyatusUserId.toString(),
      JSON.stringify([zendeskUserId.toString()]),
      zendeskUserId.toString(),
      `Zendesk User ${zendeskUserId}`,
      'zendesk_ticket',
      `zendesk-user-${zendeskUserId}`,
      JSON.stringify({
        zendesk_user_id: zendeskUserId,
        hyatus_user_id: hyatusUserId,
        created_from: 'processZendeskUserIdentities',
      }),
    ]);
  }

  /**
   * Creates a new user in the MySQL users table
   *
   * @param zendeskUserId - The Zendesk user ID to associate with the new user
   * @param pid - Process ID for logging
   * @returns Promise with the created user data including the new user_id
   */
  private async createNewHyatusUser(
    zendeskUserId: number,
    pid: string,
  ): Promise<{
    user_id: number;
    zendesk_user_id: number;
  }> {
    try {
      await this.logModel.create({
        pid,
        externalListingId: zendeskUserId.toString(),
        level: 3,
        log: `Creating new MySQL user for Zendesk user ${zendeskUserId}`,
        type: LogTypes.ZendeskContact,
        status: LogStatus.Info,
      });

      const query = `
        INSERT INTO users 
        (user_notes, user_date_created, contact_info_ids)
        VALUES (?, NOW(), ?)
      `;

      const userNotes = `Created from Zendesk user ID: ${zendeskUserId}`;
      const contactInfoIds = JSON.stringify([zendeskUserId]);

      const insertResult = await this.dataSource.query(query, [
        userNotes,
        contactInfoIds,
      ]);

      await this.logModel.create({
        pid,
        externalListingId: zendeskUserId.toString(),
        level: 3,
        log: `Successfully created MySQL user with ID ${insertResult.insertId} for Zendesk user ${zendeskUserId}`,
        type: LogTypes.ZendeskContact,
        status: LogStatus.Success,
      });

      this.logger.log(
        `Created new MySQL user with ID ${insertResult.insertId} for Zendesk user ${zendeskUserId}`,
      );

      return {
        user_id: insertResult.insertId,
        zendesk_user_id: zendeskUserId,
      };
    } catch (error) {
      await this.logModel.create({
        pid,
        externalListingId: zendeskUserId.toString(),
        level: 4,
        log: `Failed to create MySQL user for Zendesk user ${zendeskUserId}: ${error.message}`,
        type: LogTypes.ZendeskContact,
        status: LogStatus.Failed,
      });

      this.logger.error(
        `Failed to create new MySQL user for Zendesk user ${zendeskUserId}:`,
        error,
      );
      throw error;
    }
  }
}
