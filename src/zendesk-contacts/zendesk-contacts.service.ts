import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom, timeout } from 'rxjs';
import { ZendeskReservationDetailsService } from '../zendesk-reservation/zendesk-reservation-details.service';
import { ZendeskApiService } from '../zendesk-api/zendesk-api.service';
import { isValidEmail, isValidPhone } from '../utils/contact-validation';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  Log,
  LogDocument,
  LogTypes,
  LogStatus,
} from '../pms/schemas/logs.schema';
import { randomUUID } from 'crypto';

// Interface for contact database record
export interface ContactRecord {
  id: number;
  type: 'phone' | 'email' | 'thread';
  value: string;
  hyatus_user_id?: string;
  zendesk_user_ids?: string[];
  primary_zendesk_user_id?: string;
  name?: string;
  contact_type:
    | 'primary_guest'
    | 'additional_guest'
    | 'zendesk_ticket'
    | 'manual';
  source_id?: string;
  source_data?: any;
  ignore_contact?: boolean;
  created_at: Date;
  updated_at: Date;
}

@Injectable()
export class ZendeskContactsService {
  private readonly logger = new Logger(ZendeskContactsService.name);
  private readonly forewarnBaseUrl = 'https://fast.gptpricing.com/forewarn';

  constructor(
    private readonly reservationDetailsService: ZendeskReservationDetailsService,
    private readonly zendeskApiService: ZendeskApiService,
    private readonly httpService: HttpService,
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectModel(Log.name, 'listings') private logModel: Model<LogDocument>,
  ) {}

  async processReservationContacts(reservationId: string) {
    try {
      this.logger.log(`Processing contacts for reservation: ${reservationId}`);

      // Get reservation details
      const reservationData =
        await this.reservationDetailsService.getReservationDetail(
          reservationId,
        );

      let contactsProcessed = 0;
      const processedContacts: ContactRecord[] = [];

      // Extract user and zendesk info
      const userId: string | undefined =
        reservationData.user?.user_id?.toString();
      const zendeskUserId: string | undefined =
        reservationData.zendesk_user_id?.toString();

      // Process primary guest contacts
      if (reservationData.guest?.name && reservationData.guest?.email) {
        const primaryGuestName = reservationData.guest.name;
        const primaryEmail = reservationData.guest.email;
        const primaryPhone = reservationData.guest.phone;

        // Get or create Zendesk user for primary guest
        // This ensures all contacts for this hyatus_user_id share the same Zendesk user ID
        const zendeskInfo = await this.getOrCreateZendeskUserForHyatusUser(
          userId,
          primaryEmail,
          primaryPhone,
          primaryGuestName,
          true, // Update existing contacts
        );

        const zendeskUserIds = zendeskInfo?.zendesk_user_ids || [];
        const primaryZendeskUserId =
          zendeskInfo?.primary_zendesk_user_id || null;

        // Process primary guest email
        if (primaryEmail) {
          const emailContact = await this.insertOrUpdateContact({
            type: 'email',
            value: primaryEmail,
            hyatus_user_id: userId,
            zendesk_user_ids: zendeskUserIds,
            primary_zendesk_user_id: primaryZendeskUserId,
            name: primaryGuestName,
            contact_type: 'primary_guest',
            source_id: reservationId,
            source_data: {
              guest_data: reservationData.guest,
              reservation_id: reservationData.reservationId,
            },
          });
          if (emailContact) {
            processedContacts.push(emailContact);
            contactsProcessed++;

            // Link the contact with the reservation
            await this.linkContactWithReservation(
              reservationId,
              emailContact.id,
              'primary_guest',
              false, // is_primary_phone
              true, // is_primary_email
            );
          }
        }

        // Process primary guest phone
        if (primaryPhone) {
          const phoneContact = await this.insertOrUpdateContact({
            type: 'phone',
            value: primaryPhone,
            hyatus_user_id: userId,
            zendesk_user_ids: zendeskUserIds,
            primary_zendesk_user_id: primaryZendeskUserId,
            name: primaryGuestName,
            contact_type: 'primary_guest',
            source_id: reservationId,
            source_data: {
              guest_data: reservationData.guest,
              reservation_id: reservationData.reservationId,
            },
          });
          if (phoneContact) {
            processedContacts.push(phoneContact);
            contactsProcessed++;

            // Link the contact with the reservation
            await this.linkContactWithReservation(
              reservationId,
              phoneContact.id,
              'primary_guest',
              true, // is_primary_phone
              false, // is_primary_email
            );

            // Fetch and update Forewarn background check if enabled
            await this.fetchAndUpdateForewarnBackgroundCheck(
              phoneContact.id,
              primaryPhone,
            );
          }
        }
      }

      // Process additional guests contacts (with hyatus_user_id creation/lookup)
      if (
        reservationData.additionalGuests &&
        Array.isArray(reservationData.additionalGuests)
      ) {
        for (const additionalGuest of reservationData.additionalGuests) {
          if (
            additionalGuest.name &&
            (additionalGuest.email || additionalGuest.phone)
          ) {
            const additionalGuestName = `${additionalGuest.name} ${
              additionalGuest.sur_name || ''
            }`.trim();

            // Get or create hyatus user ID for this additional guest
            const additionalGuestUserId =
              await this.getOrCreateHyatusUserForAdditionalGuest(
                additionalGuest.email,
                additionalGuest.phone,
              );

            // Get or create Zendesk user for additional guest
            // This ensures all contacts for this hyatus_user_id share the same Zendesk user ID
            const zendeskInfo = await this.getOrCreateZendeskUserForHyatusUser(
              additionalGuestUserId,
              additionalGuest.email,
              additionalGuest.phone,
              additionalGuestName,
              true, // Update existing contacts
            );

            const zendeskUserIds = zendeskInfo?.zendesk_user_ids || [];
            const primaryZendeskUserId =
              zendeskInfo?.primary_zendesk_user_id || null;

            // Process additional guest email
            if (additionalGuest.email) {
              const emailContact = await this.insertOrUpdateContact({
                type: 'email',
                value: additionalGuest.email,
                hyatus_user_id: additionalGuestUserId,
                zendesk_user_ids: zendeskUserIds,
                primary_zendesk_user_id: primaryZendeskUserId,
                name: additionalGuestName,
                contact_type: 'additional_guest',
                source_id: reservationId,
                source_data: {
                  additional_guest_data: additionalGuest,
                  reservation_id: reservationData.reservationId,
                  additional_guest_id: additionalGuest.id?.toString(),
                },
              });
              if (emailContact) {
                processedContacts.push(emailContact);
                contactsProcessed++;

                // Link the contact with the additional guest if we have the additional_guest_id
                if (additionalGuest.id) {
                  await this.linkContactWithAdditionalGuest(
                    additionalGuest.id,
                    emailContact.id,
                    'email',
                  );
                }

                // Link the contact with the reservation
                await this.linkContactWithReservation(
                  reservationId,
                  emailContact.id,
                  'additional_guest',
                  false, // is_primary_phone
                  false, // is_primary_email (additional guests are not primary)
                );
              }
            }

            // Process additional guest phone
            if (additionalGuest.phone) {
              const phoneContact = await this.insertOrUpdateContact({
                type: 'phone',
                value: additionalGuest.phone,
                hyatus_user_id: additionalGuestUserId,
                zendesk_user_ids: zendeskUserIds,
                primary_zendesk_user_id: primaryZendeskUserId,
                name: additionalGuestName,
                contact_type: 'additional_guest',
                source_id: reservationId,
                source_data: {
                  additional_guest_data: additionalGuest,
                  reservation_id: reservationData.reservationId,
                  additional_guest_id: additionalGuest.id?.toString(),
                },
              });
              if (phoneContact) {
                processedContacts.push(phoneContact);
                contactsProcessed++;

                // Link the contact with the additional guest if we have the additional_guest_id
                if (additionalGuest.id) {
                  await this.linkContactWithAdditionalGuest(
                    additionalGuest.id,
                    phoneContact.id,
                    'phone',
                  );
                }

                // Link the contact with the reservation
                await this.linkContactWithReservation(
                  reservationId,
                  phoneContact.id,
                  'additional_guest',
                  false, // is_primary_phone (additional guests are not primary)
                  false, // is_primary_email
                );

                // Fetch and update Forewarn background check if enabled
                await this.fetchAndUpdateForewarnBackgroundCheck(
                  phoneContact.id,
                  additionalGuest.phone,
                );
              }
            }
          }
        }
      }

      // Process thread ID from channel_messaging table
      if (userId) {
        try {
          const threadQuery = `
            SELECT thread_id 
            FROM channel_messaging 
            WHERE reservation_id = ? 
            AND thread_id IS NOT NULL 
            LIMIT 1
          `;
          const threadResults = await this.dataSource.query(threadQuery, [
            reservationId,
          ]);

          if (threadResults && threadResults.length > 0) {
            const threadId = threadResults[0].thread_id;
            this.logger.log(
              `Found thread_id ${threadId} for reservation ${reservationId}`,
            );

            // Get or create Zendesk user for primary guest to associate with thread
            const primaryGuestName = reservationData.guest?.name;
            const primaryEmail = reservationData.guest?.email;
            const primaryPhone = reservationData.guest?.phone;

            // Get Zendesk info for the user (reuse existing or get from user)
            const zendeskInfo = await this.getOrCreateZendeskUserForHyatusUser(
              userId,
              primaryEmail,
              primaryPhone,
              primaryGuestName,
              false, // Don't update existing contacts
            );

            const zendeskUserIds = zendeskInfo?.zendesk_user_ids || [];
            const primaryZendeskUserId =
              zendeskInfo?.primary_zendesk_user_id || null;

            // Create thread contact
            const threadContact = await this.insertOrUpdateContact({
              type: 'thread',
              value: threadId,
              hyatus_user_id: userId,
              zendesk_user_ids: zendeskUserIds,
              primary_zendesk_user_id: primaryZendeskUserId,
              name: primaryGuestName,
              contact_type: 'primary_guest',
              source_id: reservationId,
              source_data: {
                reservation_id: reservationData.reservationId,
                source: 'channel_messaging',
              },
            });

            if (threadContact) {
              processedContacts.push(threadContact);
              contactsProcessed++;

              // Link the thread contact with the reservation as primary thread
              await this.linkContactWithReservation(
                reservationId,
                threadContact.id,
                'primary_guest',
                false, // is_primary_phone
                false, // is_primary_email
                true, // is_primary_thread
              );
            }
          }
        } catch (error) {
          this.logger.warn(
            `Failed to process thread from channel_messaging for reservation ${reservationId}: ${error.message}`,
          );
        }
      }

      // Process Zendesk identities if we have a zendesk user ID
      if (zendeskUserId && userId) {
        try {
          const zendeskContacts = await this.processZendeskIdentities(
            zendeskUserId,
            userId,
            reservationId,
          );
          processedContacts.push(...zendeskContacts);
          contactsProcessed += zendeskContacts.length;
        } catch (error) {
          this.logger.warn(
            `Failed to process Zendesk identities for user ${zendeskUserId}: ${error.message}`,
          );
        }
      }

      this.logger.log(
        `Processed ${contactsProcessed} contacts for reservation: ${reservationId}`,
      );

      return {
        reservation_id: reservationId,
        contacts_processed: contactsProcessed,
        contacts: processedContacts,
        message: `Successfully processed ${contactsProcessed} contacts`,
      };
    } catch (error) {
      this.logger.error(
        `Failed to process reservation contacts: ${reservationId}`,
        error,
      );
      throw error;
    }
  }

  /**
   * Get background check from Forewarn API if it already exists in the database
   * @param phoneNumber The phone number to check
   * @returns Background check data if exists, null otherwise
   */
  private async getForewarnBackgroundCheck(
    phoneNumber: string,
  ): Promise<any | null> {
    try {
      const url = `${this.forewarnBaseUrl}/background-check`;

      this.logger.log(`Fetching Forewarn background check for: ${phoneNumber}`);

      const response = await firstValueFrom(
        this.httpService
          .get(url, {
            params: { number: phoneNumber },
            headers: {
              accept: 'application/json',
            },
            timeout: 30000, // 30 seconds timeout
          })
          .pipe(timeout(31000)),
      );

      if (response.data) {
        // Check if the result array is empty or doesn't exist
        if (
          response.data.result &&
          Array.isArray(response.data.result) &&
          response.data.result.length > 0
        ) {
          this.logger.log(
            `Successfully retrieved Forewarn background check for: ${phoneNumber}`,
          );
          return response.data;
        } else {
          // Empty result means no background check exists yet
          this.logger.debug(
            `No existing Forewarn background check found for: ${phoneNumber} (empty result)`,
          );
          return null;
        }
      }

      return null;
    } catch (error) {
      // If 404 or not found, that's okay - it means no background check exists yet
      if (error.response?.status === 404) {
        this.logger.debug(
          `No existing Forewarn background check found for: ${phoneNumber}`,
        );
        return null;
      }

      this.logger.warn(
        `Failed to fetch Forewarn background check for ${phoneNumber}:`,
        error.message,
      );
      return null;
    }
  }

  /**
   * Store/request a new background check via Forewarn API
   * @param phoneNumber The phone number to check
   * @returns Background check data
   */
  private async storeForewarnBackgroundCheck(
    phoneNumber: string,
  ): Promise<any | null> {
    try {
      const url = `${this.forewarnBaseUrl}/background-check`;

      this.logger.log(
        `Requesting Forewarn background check for: ${phoneNumber}`,
      );

      const response = await firstValueFrom(
        this.httpService
          .post(
            url,
            { number: phoneNumber },
            {
              headers: {
                'Content-Type': 'application/json',
                accept: 'application/json',
              },
              timeout: 300000, // 30 seconds timeout
            },
          )
          .pipe(timeout(310000)),
      );

      if (response.data) {
        this.logger.log(
          `Successfully stored/retrieved Forewarn background check for: ${phoneNumber}`,
          response.data,
        );
        return response.data;
      }

      return null;
    } catch (error) {
      this.logger.error(
        `Failed to store Forewarn background check for ${phoneNumber}:`,
        error.message,
      );
      return null;
    }
  }

  /**
   * Get or create a background check for a phone number
   * First tries to get existing check, if not found, requests a new one
   * @param phoneNumber The phone number to check
   * @returns Background check data
   */
  private async getOrCreateForewarnBackgroundCheck(
    phoneNumber: string,
  ): Promise<any | null> {
    // First try to get existing background check
    let backgroundCheck = await this.getForewarnBackgroundCheck(phoneNumber);

    // If no existing check, request a new one
    if (!backgroundCheck) {
      backgroundCheck = await this.storeForewarnBackgroundCheck(phoneNumber);
    }

    return backgroundCheck;
  }

  /**
   * Fetch or create Forewarn background check and update contact
   * @param contactId The contact ID to update
   * @param phoneNumber The phone number to check
   */
  private async fetchAndUpdateForewarnBackgroundCheck(
    contactId: number,
    phoneNumber: string,
  ): Promise<void> {
    try {
      const backgroundCheck =
        await this.getOrCreateForewarnBackgroundCheck(phoneNumber);

      if (backgroundCheck) {
        this.logger.log(
          `Forewarn background check retrieved for phone: ${phoneNumber}`,
        );

        // Update the contact's source_data with background check
        const contactQuery = 'SELECT * FROM contacts WHERE id = ?';
        const contacts = await this.dataSource.query(contactQuery, [contactId]);

        if (contacts.length > 0) {
          const contact = contacts[0];
          let sourceData = {};

          // Parse existing source_data
          if (contact.source_data) {
            try {
              sourceData =
                typeof contact.source_data === 'string'
                  ? JSON.parse(contact.source_data)
                  : contact.source_data;
            } catch (error) {
              this.logger.warn(
                `Failed to parse existing source_data for contact ${contactId}:`,
                error,
              );
            }
          }

          // Merge background check data
          sourceData = {
            ...sourceData,
            forewarn_background_check: backgroundCheck,
          };

          // Update the contact
          const updateQuery = `
            UPDATE contacts 
            SET source_data = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
          `;

          await this.dataSource.query(updateQuery, [
            JSON.stringify(sourceData),
            contactId,
          ]);

          this.logger.log(
            `Updated contact ${contactId} with Forewarn background check`,
          );
        }
      }
    } catch (error) {
      // Log but don't fail if background check fails
      this.logger.warn(
        `Background check failed for phone ${phoneNumber}, contact ${contactId}:`,
        error,
      );
    }
  }

  /**
   * Insert or update a contact in the database
   * Ensures unique values across all contacts
   */
  private async insertOrUpdateContact(contactData: {
    type: 'phone' | 'email' | 'thread';
    value: string;
    hyatus_user_id?: string | null;
    zendesk_user_ids?: string[];
    primary_zendesk_user_id?: string | null;
    name?: string;
    contact_type:
      | 'primary_guest'
      | 'additional_guest'
      | 'zendesk_ticket'
      | 'manual';
    source_id?: string;
    source_data?: any;
    ignore_contact?: boolean;
  }): Promise<ContactRecord | null> {
    let existingContacts: any[] = [];
    try {
      // Normalize email to lowercase for consistency
      if (contactData.type === 'email' && contactData.value) {
        contactData.value = contactData.value.toLowerCase().trim();
      }

      // Validate contact value based on type
      let isValid = true;
      if (contactData.type === 'email') {
        isValid = isValidEmail(contactData.value);
      } else if (contactData.type === 'phone') {
        isValid = isValidPhone(contactData.value);
      }
      // thread type doesn't need validation - any string is valid

      if (!isValid) {
        this.logger.warn(
          `Skipping invalid contact value: ${contactData.type} - "${contactData.value}"`,
        );
        return null;
      }

      // Check if contact with this value already exists
      const existingContactQuery = `
        SELECT * FROM contacts 
        WHERE type = ? AND value = ?
        LIMIT 1
      `;
      existingContacts = await this.dataSource.query(existingContactQuery, [
        contactData.type,
        contactData.value,
      ]);

      if (existingContacts.length > 0) {
        const existingContact = existingContacts[0];
        // Update existing contact with new information if needed
        // For additional guests: update hyatus_user_id if provided and (currently null OR contact is additional_guest type)
        const updateQuery = `
          UPDATE contacts 
          SET 
            hyatus_user_id = CASE 
              WHEN ? IS NOT NULL AND (hyatus_user_id IS NULL OR contact_type = 'additional_guest') THEN ?
              WHEN ? IS NOT NULL AND contact_type != 'additional_guest' THEN ?
              ELSE hyatus_user_id 
            END,
            zendesk_user_ids = CASE 
              WHEN ? IS NOT NULL AND contact_type != 'additional_guest' THEN ?
              ELSE zendesk_user_ids 
            END,
            primary_zendesk_user_id = CASE 
              WHEN ? IS NOT NULL AND contact_type != 'additional_guest' THEN ?
              ELSE primary_zendesk_user_id 
            END,
            name = COALESCE(?, name),
            contact_type = CASE
              WHEN ? = 'additional_guest' AND contact_type = 'additional_guest' THEN 'additional_guest'
              WHEN ? != 'additional_guest' THEN ?
              ELSE contact_type
            END,
            source_data = COALESCE(?, source_data),
            ignore_contact = COALESCE(?, ignore_contact),
            updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `;

        const zendeskUserIdsJson = contactData.zendesk_user_ids?.length
          ? JSON.stringify(contactData.zendesk_user_ids)
          : null;

        // Safely stringify source_data
        let sourceDataJson = null;
        if (contactData.source_data) {
          try {
            sourceDataJson =
              typeof contactData.source_data === 'string'
                ? contactData.source_data
                : JSON.stringify(contactData.source_data);
          } catch (jsonError) {
            this.logger.warn(
              `Failed to stringify source_data for ${contactData.type} - ${contactData.value}:`,
              jsonError,
            );
            sourceDataJson = null;
          }
        }

        await this.dataSource.query(updateQuery, [
          contactData.hyatus_user_id,
          contactData.hyatus_user_id,
          contactData.hyatus_user_id,
          contactData.hyatus_user_id,
          zendeskUserIdsJson,
          zendeskUserIdsJson,
          contactData.primary_zendesk_user_id,
          contactData.primary_zendesk_user_id,
          contactData.name,
          contactData.contact_type,
          contactData.contact_type,
          contactData.contact_type,
          sourceDataJson,
          contactData.ignore_contact !== undefined ? (contactData.ignore_contact ? 1 : 0) : null,
          existingContact.id,
        ]);

        // Return updated contact
        const updatedContacts = await this.dataSource.query(
          'SELECT * FROM contacts WHERE id = ?',
          [existingContact.id],
        );
        this.logger.log(
          `Updated existing contact: ${contactData.type} - ${contactData.value}`,
        );
        return this.parseContactRecord(updatedContacts[0]);
      } else {
        // Insert new contact
        const insertQuery = `
          INSERT INTO contacts (
            type, value, hyatus_user_id, zendesk_user_ids, primary_zendesk_user_id,
            name, contact_type, source_id, source_data, ignore_contact
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        const zendeskUserIdsJson = contactData.zendesk_user_ids?.length
          ? JSON.stringify(contactData.zendesk_user_ids)
          : null;

        // Safely stringify source_data for insert
        let sourceDataJson = null;
        if (contactData.source_data) {
          try {
            sourceDataJson =
              typeof contactData.source_data === 'string'
                ? contactData.source_data
                : JSON.stringify(contactData.source_data);
          } catch (jsonError) {
            this.logger.warn(
              `Failed to stringify source_data for insert ${contactData.type} - ${contactData.value}:`,
              jsonError,
            );
            sourceDataJson = null;
          }
        }

        const result = await this.dataSource.query(insertQuery, [
          contactData.type,
          contactData.value,
          contactData.hyatus_user_id,
          zendeskUserIdsJson,
          contactData.primary_zendesk_user_id,
          contactData.name,
          contactData.contact_type,
          contactData.source_id,
          sourceDataJson,
          contactData.ignore_contact ? 1 : 0,
        ]);

        // Return newly created contact
        const newContacts = await this.dataSource.query(
          'SELECT * FROM contacts WHERE id = ?',
          [result.insertId],
        );

        this.logger.log(
          `Inserted new contact: ${contactData.type} - ${contactData.value}`,
        );
        return this.parseContactRecord(newContacts[0]);
      }
    } catch (error) {
      this.logger.error(
        `Error inserting/updating contact ${contactData.type} - ${contactData.value}:`,
        error,
      );
      // Still try to return the existing contact if it exists
      if (existingContacts && existingContacts.length > 0) {
        return this.parseContactRecord(existingContacts[0]);
      }
      return null;
    }
  }

  /**
   * Process Zendesk identities and save them as individual contacts
   */
  private async processZendeskIdentities(
    zendeskUserId: string,
    hyatusUserId: string,
    reservationId: string,
  ): Promise<ContactRecord[]> {
    try {
      const identitiesResponse =
        await this.zendeskApiService.fetchZendeskUserIdentities(
          parseInt(zendeskUserId),
        );

      if (!identitiesResponse?.identities?.length) {
        return [];
      }

      const processedContacts: ContactRecord[] = [];

      for (const identity of identitiesResponse.identities) {
        // Only process email and phone identities
        if (identity.type === 'email' || identity.type === 'phone_number') {
          const contactType = identity.type === 'email' ? 'email' : 'phone';
          const contactValue = identity.value;

          // Skip placeholder emails
          if (
            contactType === 'email' &&
            contactValue.includes('guest.unknown_email+')
          ) {
            continue;
          }

          const sourceId = `zendesk-identity-${identity.id}`;

          const contact = await this.insertOrUpdateContact({
            type: contactType,
            value: contactValue,
            hyatus_user_id: hyatusUserId,
            zendesk_user_ids: [zendeskUserId],
            primary_zendesk_user_id: zendeskUserId,
            name: `Zendesk User ${zendeskUserId}`,
            contact_type: 'zendesk_ticket',
            source_id: sourceId,
            source_data: {
              zendesk_identity: identity,
              zendesk_user_id: zendeskUserId,
              reservation_id: reservationId,
            },
          });

          if (contact) {
            processedContacts.push(contact);

            // Link the contact with the reservation
            await this.linkContactWithReservation(
              reservationId,
              contact.id,
              'zendesk_identity',
              contactType === 'phone' && (identity.primary || false),
              contactType === 'email' && (identity.primary || false),
            );
          }
        }
      }

      this.logger.log(
        `Processed ${processedContacts.length} Zendesk identities for user ${zendeskUserId}`,
      );

      return processedContacts;
    } catch (error) {
      this.logger.error(
        `Error processing Zendesk identities for user ${zendeskUserId}:`,
        error,
      );
      throw error;
    }
  }

  /**
   * Parse contact record from database result
   */
  private parseContactRecord(dbRecord: any): ContactRecord {
    // Safely parse JSON fields
    let zendeskUserIds = [];
    if (dbRecord.zendesk_user_ids) {
      try {
        zendeskUserIds =
          typeof dbRecord.zendesk_user_ids === 'string'
            ? JSON.parse(dbRecord.zendesk_user_ids)
            : dbRecord.zendesk_user_ids;
      } catch (error) {
        this.logger.warn(
          `Failed to parse zendesk_user_ids for contact ${dbRecord.id}:`,
          error,
        );
        zendeskUserIds = [];
      }
    }

    let sourceData = null;
    if (dbRecord.source_data) {
      try {
        sourceData =
          typeof dbRecord.source_data === 'string'
            ? JSON.parse(dbRecord.source_data)
            : dbRecord.source_data;
      } catch (error) {
        this.logger.warn(
          `Failed to parse source_data for contact ${dbRecord.id}:`,
          error,
        );
        sourceData = null;
      }
    }

    return {
      id: dbRecord.id,
      type: dbRecord.type,
      value: dbRecord.value,
      hyatus_user_id: dbRecord.hyatus_user_id,
      zendesk_user_ids: zendeskUserIds,
      primary_zendesk_user_id: dbRecord.primary_zendesk_user_id,
      name: dbRecord.name,
      contact_type: dbRecord.contact_type,
      source_id: dbRecord.source_id,
      source_data: sourceData,
      created_at: dbRecord.created_at,
      updated_at: dbRecord.updated_at,
    };
  }

  /**
   * Get all contacts for a specific hyatus user
   */
  async getContactsByHyatusUserId(
    hyatusUserId: string,
  ): Promise<ContactRecord[]> {
    try {
      const query = `
        SELECT * FROM contacts 
        WHERE hyatus_user_id = ?
        ORDER BY created_at ASC
      `;
      const contacts = await this.dataSource.query(query, [hyatusUserId]);
      return contacts.map((contact) => this.parseContactRecord(contact));
    } catch (error) {
      this.logger.error(
        `Error fetching contacts for user ${hyatusUserId}:`,
        error,
      );
      throw error;
    }
  }

  /**
   * Get all contacts by type and value
   */
  async getContactsByTypeAndValue(
    type: 'phone' | 'email',
    value: string,
  ): Promise<ContactRecord[]> {
    try {
      // Normalize email to lowercase for consistency
      if (type === 'email' && value) {
        value = value.toLowerCase().trim();
      }

      const query = `
        SELECT * FROM contacts 
        WHERE type = ? AND value = ?
        ORDER BY created_at ASC
      `;
      const contacts = await this.dataSource.query(query, [type, value]);
      return contacts.map((contact) => this.parseContactRecord(contact));
    } catch (error) {
      this.logger.error(`Error fetching contacts for ${type}: ${value}`, error);
      throw error;
    }
  }

  /**
   * Check if a hyatus user exists by email or phone
   * Returns the user_id if found, null otherwise
   */
  private async findHyatusUserByContact(
    email?: string,
    phone?: string,
    threadId?: string,
  ): Promise<string | null> {
    try {
      // Normalize email to lowercase for consistency
      if (email) {
        email = email.toLowerCase().trim();
      }

      // First check contacts table for existing hyatus_user_id
      const contactQueries = [];
      const contactParams = [];

      if (email) {
        contactQueries.push(`(type = 'email' AND value = ?)`);
        contactParams.push(email);
      }
      if (phone) {
        contactQueries.push(`(type = 'phone' AND value = ?)`);
        contactParams.push(phone);
      }
      if (threadId) {
        contactQueries.push(`(type = 'thread' AND value = ?)`);
        contactParams.push(threadId);
      }

      if (contactQueries.length === 0) {
        return null;
      }

      const contactQuery = `
        SELECT hyatus_user_id FROM contacts 
        WHERE (${contactQueries.join(' OR ')}) 
        AND hyatus_user_id IS NOT NULL 
        AND (ignore_contact IS NULL OR ignore_contact = 0)
        LIMIT 1
      `;

      const existingContacts = await this.dataSource.query(
        contactQuery,
        contactParams,
      );

      if (existingContacts.length > 0 && existingContacts[0].hyatus_user_id) {
        return existingContacts[0].hyatus_user_id;
      }

      // If not found in contacts, check reservations table
      // const reservationQueries = [];
      // const reservationParams = [];

      // if (email) {
      //   reservationQueries.push(`email = ?`);
      //   reservationParams.push(email);
      // }
      // if (phone) {
      //   reservationQueries.push(`phone = ?`);
      //   reservationParams.push(phone);
      // }

      // const reservationQuery = `
      //   SELECT user_id FROM reservations 
      //   WHERE (${reservationQueries.join(' OR ')}) 
      //   AND user_id IS NOT NULL 
      //   LIMIT 1
      // `;

      // const existingReservations = await this.dataSource.query(
      //   reservationQuery,
      //   reservationParams,
      // );

      // if (existingReservations.length > 0 && existingReservations[0].user_id) {
      //   return existingReservations[0].user_id.toString();
      // }

      return null;
    } catch (error) {
      this.logger.error(
        `Error finding hyatus user by contact - email: ${email}, phone: ${phone}, threadId: ${threadId}:`,
        error,
      );
      return null;
    }
  }

  /**
   * Create a new user in the users table and return the user_id
   */
  private async createHyatusUser(): Promise<string> {
    try {
      // Insert new user with auto-increment user_id
      const insertQuery = `
        INSERT INTO users (user_date_created) 
        VALUES (CURRENT_TIMESTAMP)
      `;

      const result = await this.dataSource.query(insertQuery);
      const newUserId = result.insertId.toString();

      this.logger.log(`Created new hyatus user with ID: ${newUserId}`);
      return newUserId;
    } catch (error) {
      this.logger.error('Error creating new hyatus user:', error);
      throw error;
    }
  }

  /**
   * Get or create hyatus user ID for additional guest
   * Checks if user exists by email/phone, creates new one if not
   */
  private async getOrCreateHyatusUserForAdditionalGuest(
    email?: string,
    phone?: string,
  ): Promise<string> {
    try {
      // First try to find existing user
      const existingUserId = await this.findHyatusUserByContact(email, phone);

      if (existingUserId) {
        this.logger.log(
          `Found existing hyatus user ${existingUserId} for additional guest - email: ${email}, phone: ${phone}`,
        );
        return existingUserId;
      }

      // Create new user if not found
      const newUserId = await this.createHyatusUser();
      this.logger.log(
        `Created new hyatus user ${newUserId} for additional guest - email: ${email}, phone: ${phone}`,
      );
      return newUserId;
    } catch (error) {
      this.logger.error(
        `Error getting or creating hyatus user for additional guest - email: ${email}, phone: ${phone}:`,
        error,
      );
      throw error;
    }
  }

  /**
   * Link a contact with an additional guest in the additional_guest_contacts table
   */
  private async linkContactWithAdditionalGuest(
    additionalGuestId: number,
    contactId: number,
    role: string = 'guest',
  ): Promise<void> {
    try {
      // Check if the link already exists
      const existingLinkQuery = `
        SELECT * FROM additional_guest_contacts 
        WHERE additional_guest_id = ? AND contact_id = ?
        LIMIT 1
      `;

      const existingLinks = await this.dataSource.query(existingLinkQuery, [
        additionalGuestId,
        contactId,
      ]);

      if (existingLinks.length > 0) {
        this.logger.log(
          `Link already exists between additional_guest_id ${additionalGuestId} and contact_id ${contactId}`,
        );
        return;
      }

      // Create the link
      const insertLinkQuery = `
        INSERT INTO additional_guest_contacts (additional_guest_id, contact_id, role, linked_at)
        VALUES (?, ?, ?, CURRENT_TIMESTAMP)
      `;

      await this.dataSource.query(insertLinkQuery, [
        additionalGuestId,
        contactId,
        role,
      ]);

      this.logger.log(
        `Successfully linked additional_guest_id ${additionalGuestId} with contact_id ${contactId}`,
      );
    } catch (error) {
      this.logger.error(
        `Error linking additional_guest_id ${additionalGuestId} with contact_id ${contactId}:`,
        error,
      );
      throw error;
    }
  }

  /**
   * Find additional guests by contact ID
   */
  async findAdditionalGuestsByContactId(contactId: number): Promise<any[]> {
    try {
      const query = `
        SELECT 
          ag.id,
          ag.reservation_id,
          ag.name,
          ag.sur_name,
          ag.email,
          ag.phone,
          ag.is_primary_guest,
          agc.role,
          agc.linked_at
        FROM additional_guest_contacts agc
        JOIN additional_guests ag ON agc.additional_guest_id = ag.id
        WHERE agc.contact_id = ?
        ORDER BY agc.linked_at DESC
      `;

      const additionalGuests = await this.dataSource.query(query, [contactId]);

      this.logger.log(
        `Found ${additionalGuests.length} additional guests for contact_id ${contactId}`,
      );

      return additionalGuests;
    } catch (error) {
      this.logger.error(
        `Error finding additional guests for contact_id ${contactId}:`,
        error,
      );
      throw error;
    }
  }

  /**
   * Find contacts by additional guest ID
   */
  async findContactsByAdditionalGuestId(
    additionalGuestId: number,
  ): Promise<ContactRecord[]> {
    try {
      const query = `
        SELECT 
          c.*,
          agc.role,
          agc.linked_at
        FROM additional_guest_contacts agc
        JOIN contacts c ON agc.contact_id = c.id
        WHERE agc.additional_guest_id = ?
        ORDER BY agc.linked_at DESC
      `;

      const contacts = await this.dataSource.query(query, [additionalGuestId]);

      this.logger.log(
        `Found ${contacts.length} contacts for additional_guest_id ${additionalGuestId}`,
      );

      return contacts.map((contact) => this.parseContactRecord(contact));
    } catch (error) {
      this.logger.error(
        `Error finding contacts for additional_guest_id ${additionalGuestId}:`,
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
    role: string = 'guest',
    isPrimaryPhone: boolean = false,
    isPrimaryEmail: boolean = false,
    isPrimaryThread: boolean = false,
    secondaryMapping: boolean = false,
  ): Promise<void> {
    try {
      // Check if contact should be ignored (e.g., channel-shared contacts)
      const contactCheckQuery = `
        SELECT ignore_contact, type, value, contact_type 
        FROM contacts 
        WHERE id = ?
        LIMIT 1
      `;
      const contactResult = await this.dataSource.query(contactCheckQuery, [contactId]);
      
      if (contactResult.length > 0 && contactResult[0].ignore_contact) {
        this.logger.log(
          `Skipping reservation mapping for ignored contact ${contactId} (${contactResult[0].type}: ${contactResult[0].value}, contact_type: ${contactResult[0].contact_type}) to reservation ${reservationId}`,
        );
        return;
      }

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
        // Update existing link with new flags if needed
        const existingLink = existingLinks[0];
        const needsUpdate =
          (isPrimaryPhone && !existingLink.is_primary_phone) ||
          (isPrimaryEmail && !existingLink.is_primary_email) ||
          (isPrimaryThread && !existingLink.is_primary_thread) ||
          role !== existingLink.role ||
          (secondaryMapping && !existingLink.secondary_mapping);

        if (needsUpdate) {
          const updateQuery = `
            UPDATE reservation_contacts 
            SET 
              role = ?,
              is_primary_phone = ?,
              is_primary_email = ?,
              is_primary_thread = ?,
              secondary_mapping = ?,
              linked_at = CURRENT_TIMESTAMP
            WHERE reservation_id = ? AND contact_id = ?
          `;

          await this.dataSource.query(updateQuery, [
            role,
            isPrimaryPhone ? 1 : 0,
            isPrimaryEmail ? 1 : 0,
            isPrimaryThread ? 1 : 0,
            secondaryMapping ? 1 : 0,
            reservationId,
            contactId,
          ]);

          this.logger.log(
            `Updated link between reservation_id ${reservationId} and contact_id ${contactId}`,
          );
        } else {
          this.logger.log(
            `Link already exists between reservation_id ${reservationId} and contact_id ${contactId}`,
          );
        }
        return;
      }

      // Create the link
      const insertLinkQuery = `
        INSERT INTO reservation_contacts (reservation_id, contact_id, role, is_primary_phone, is_primary_email, is_primary_thread, secondary_mapping, linked_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      `;

      await this.dataSource.query(insertLinkQuery, [
        reservationId,
        contactId,
        role,
        isPrimaryPhone ? 1 : 0,
        isPrimaryEmail ? 1 : 0,
        isPrimaryThread ? 1 : 0,
        secondaryMapping ? 1 : 0,
      ]);

      this.logger.log(
        `Successfully linked reservation_id ${reservationId} with contact_id ${contactId} (secondary_mapping: ${secondaryMapping})`,
      );
    } catch (error) {
      this.logger.error(
        `Error linking reservation_id ${reservationId} with contact_id ${contactId}:`,
        error,
      );
      throw error;
    }
  }

  /**
   * Find all contacts for a specific reservation
   */
  async findContactsByReservationId(
    reservationId: string,
  ): Promise<ContactRecord[]> {
    try {
      const query = `
        SELECT 
          c.*,
          rc.role,
          rc.is_primary_phone,
          rc.is_primary_email,
          rc.linked_at
        FROM reservation_contacts rc
        JOIN contacts c ON rc.contact_id = c.id
        WHERE rc.reservation_id = ?
        ORDER BY rc.is_primary_email DESC, rc.is_primary_phone DESC, rc.linked_at DESC
      `;

      const contacts = await this.dataSource.query(query, [reservationId]);

      this.logger.log(
        `Found ${contacts.length} contacts for reservation_id ${reservationId}`,
      );

      return contacts.map((contact) => this.parseContactRecord(contact));
    } catch (error) {
      this.logger.error(
        `Error finding contacts for reservation_id ${reservationId}:`,
        error,
      );
      throw error;
    }
  }

  /**
   * Find all reservations for a specific contact
   */
  async findReservationsByContactId(contactId: number): Promise<any[]> {
    try {
      const query = `
        SELECT 
          r.*,
          rc.role,
          rc.is_primary_phone,
          rc.is_primary_email,
          rc.linked_at
        FROM reservation_contacts rc
        JOIN reservations r ON rc.reservation_id = r.reservation_id
        WHERE rc.contact_id = ?
        ORDER BY rc.linked_at DESC
      `;

      const reservations = await this.dataSource.query(query, [contactId]);

      this.logger.log(
        `Found ${reservations.length} reservations for contact_id ${contactId}`,
      );

      return reservations;
    } catch (error) {
      this.logger.error(
        `Error finding reservations for contact_id ${contactId}:`,
        error,
      );
      throw error;
    }
  }

  /**
   * Get or create hyatus_user_id for a reservation
   * Returns existing user_id if not null, otherwise finds/creates based on contacts
   */
  async getOrCreateHyatusUserIdForReservation(
    reservationId: string,
  ): Promise<{ hyatus_user_id: string; created: boolean; message: string }> {
    try {
      this.logger.log(
        `Getting or creating hyatus_user_id for reservation: ${reservationId}`,
      );

      // First, get the reservation data
      const reservationQuery = `
        SELECT 
          user_id, 
          email, 
          phone, 
          zendesk_user_id,
          name,
          sur_name
        FROM reservations 
        WHERE reservation_id = ?
        LIMIT 1
      `;

      const reservations = await this.dataSource.query(reservationQuery, [
        reservationId,
      ]);

      if (!reservations || reservations.length === 0) {
        throw new Error(`Reservation ${reservationId} not found`);
      }

      const reservation = reservations[0];

      // If user_id is not null, return it
      if (reservation.user_id) {
        this.logger.log(
          `Found existing user_id ${reservation.user_id} for reservation ${reservationId}`,
        );
        return {
          hyatus_user_id: reservation.user_id.toString(),
          created: false,
          message: `Existing user_id found: ${reservation.user_id}`,
        };
      }

      // user_id is null, so we need to check contacts
      this.logger.log(
        `user_id is null for reservation ${reservationId}, checking contacts`,
      );

      // Check if any existing contacts match this reservation's email, phone, or zendesk_user_id
      const contactSearchQueries = [];
      const contactSearchParams = [];

      if (reservation.email) {
        contactSearchQueries.push(`(type = 'email' AND value = ?)`);
        contactSearchParams.push(reservation.email);
      }

      if (reservation.phone) {
        contactSearchQueries.push(`(type = 'phone' AND value = ?)`);
        contactSearchParams.push(reservation.phone);
      }

      if (reservation.zendesk_user_id) {
        contactSearchQueries.push(
          `JSON_CONTAINS(zendesk_user_ids, ?, '$') OR primary_zendesk_user_id = ?`,
        );
        contactSearchParams.push(
          JSON.stringify(reservation.zendesk_user_id.toString()),
          reservation.zendesk_user_id.toString(),
        );
      }

      let existingHyatusUserId = null;

      if (contactSearchQueries.length > 0) {
        const contactSearchQuery = `
          SELECT hyatus_user_id 
          FROM contacts 
          WHERE (${contactSearchQueries.join(' OR ')}) 
          AND hyatus_user_id IS NOT NULL
          AND (ignore_contact IS NULL OR ignore_contact = 0)
          LIMIT 1
        `;

        const existingContacts = await this.dataSource.query(
          contactSearchQuery,
          contactSearchParams,
        );

        if (existingContacts.length > 0) {
          existingHyatusUserId = existingContacts[0].hyatus_user_id;
          this.logger.log(
            `Found existing hyatus_user_id ${existingHyatusUserId} from contacts for reservation ${reservationId}`,
          );
        }
      }

      // If we found an existing hyatus_user_id, use it
      if (existingHyatusUserId) {
        // Create contacts for this reservation if they don't exist and link them
        await this.createAndLinkReservationContacts(
          reservationId,
          reservation,
          existingHyatusUserId,
        );

        return {
          hyatus_user_id: existingHyatusUserId,
          created: false,
          message: `Found existing hyatus_user_id from contacts: ${existingHyatusUserId}`,
        };
      }

      // No existing user found, create a new one
      this.logger.log(
        `No existing hyatus_user_id found, creating new user for reservation ${reservationId}`,
      );

      const newUserId = await this.createHyatusUser();

      // Create contacts for this reservation and link them
      await this.createAndLinkReservationContacts(
        reservationId,
        reservation,
        newUserId,
      );

      return {
        hyatus_user_id: newUserId,
        created: true,
        message: `Created new hyatus_user_id: ${newUserId}`,
      };
    } catch (error) {
      this.logger.error(
        `Error getting or creating hyatus_user_id for reservation ${reservationId}:`,
        error,
      );
      throw error;
    }
  }

  /**
   * Create and link contacts for a reservation
   */
  private async createAndLinkReservationContacts(
    reservationId: string,
    reservation: any,
    hyatusUserId: string,
  ): Promise<void> {
    try {
      const guestName = `${reservation.name || ''} ${
        reservation.sur_name || ''
      }`.trim();

      // Create email contact if available
      if (reservation.email) {
        const emailContact = await this.insertOrUpdateContact({
          type: 'email',
          value: reservation.email,
          hyatus_user_id: hyatusUserId,
          zendesk_user_ids: reservation.zendesk_user_id
            ? [reservation.zendesk_user_id.toString()]
            : [],
          primary_zendesk_user_id:
            reservation.zendesk_user_id?.toString() || null,
          name: guestName || 'Unknown Guest',
          contact_type: 'primary_guest',
          source_id: reservationId,
          source_data: {
            reservation_data: reservation,
            reservation_id: reservationId,
          },
        });

        if (emailContact) {
          // Link with reservation
          await this.linkContactWithReservation(
            reservationId,
            emailContact.id,
            'primary_guest',
            false, // is_primary_phone
            true, // is_primary_email
          );
        }
      }

      // Create phone contact if available
      if (reservation.phone) {
        const phoneContact = await this.insertOrUpdateContact({
          type: 'phone',
          value: reservation.phone,
          hyatus_user_id: hyatusUserId,
          zendesk_user_ids: reservation.zendesk_user_id
            ? [reservation.zendesk_user_id.toString()]
            : [],
          primary_zendesk_user_id:
            reservation.zendesk_user_id?.toString() || null,
          name: guestName || 'Unknown Guest',
          contact_type: 'primary_guest',
          source_id: reservationId,
          source_data: {
            reservation_data: reservation,
            reservation_id: reservationId,
          },
        });

        if (phoneContact) {
          // Link with reservation
          await this.linkContactWithReservation(
            reservationId,
            phoneContact.id,
            'primary_guest',
            true, // is_primary_phone
            false, // is_primary_email
          );
        }
      }

      this.logger.log(
        `Created and linked contacts for reservation ${reservationId} with hyatus_user_id ${hyatusUserId}`,
      );
    } catch (error) {
      this.logger.error(
        `Error creating and linking contacts for reservation ${reservationId}:`,
        error,
      );
      throw error;
    }
  }

  /**
   * PUBLIC METHODS FOR RESERVATION CONTACT MANAGEMENT API
   */

  /**
   * Process thread ID for a Zendesk ticket
   *
   * This method:
   * 1. Checks if thread exists in contacts table (type='thread', value=threadId)
   * 2. Queries channel_messaging for reservation_id
   * 3. Calls RU API if needed to get parentID (reservation_id)
   * 4. Creates/updates contact with type='thread' and value=threadId
   * 5. Links thread contact to reservation_contacts
   * 6. Syncs thread contact with related email/phone contacts (shares hyatus_user_id and zendesk_user_ids)
   *
   * @param threadId - The thread ID from the Zendesk ticket
   * @param zendeskUserId - The Zendesk user ID associated with the ticket
   * @param zendeskUserName - The name of the Zendesk user
   * @returns Object containing reservation_id, hyatus_user_id, and contact details
   */
  async processThreadId(
    threadId: number | string,
    zendeskUserId: number,
    zendeskUserName?: string,
  ): Promise<{
    reservation_id: string | null;
    hyatus_user_id: string | null;
    contact_id: number | null;
    thread_contact_created: boolean;
    thread_contact_updated: boolean;
  }> {
    try {
      this.logger.log(
        `Processing thread ID ${threadId} for Zendesk user ${zendeskUserId}`,
      );

      const threadIdStr = threadId.toString();
      let reservationId: string | null = null;
      let hyatusUserId: string | null = null;
      let contactId: number | null = null;
      let threadContactCreated = false;
      let threadContactUpdated = false;

      // Step 1: Check if thread already exists in contacts table
      const existingThreadContactQuery = `
        SELECT id, hyatus_user_id, primary_zendesk_user_id, zendesk_user_ids
        FROM contacts 
        WHERE type = 'thread' AND value = ?
        LIMIT 1
      `;
      const existingThreadContacts = await this.dataSource.query(
        existingThreadContactQuery,
        [threadIdStr],
      );

      // Step 2: Get reservation_id from channel_messaging table
      const channelMessagingQuery = `
        SELECT reservation_id 
        FROM channel_messaging 
        WHERE thread_id = ? 
        LIMIT 1
      `;
      const channelMessagingResults = await this.dataSource.query(
        channelMessagingQuery,
        [threadIdStr],
      );

      if (
        channelMessagingResults.length > 0 &&
        channelMessagingResults[0].reservation_id
      ) {
        reservationId = channelMessagingResults[0].reservation_id;
        this.logger.log(
          `Found reservation ${reservationId} for thread ${threadId} in channel_messaging`,
        );
      } else {
        // Step 3: If not in channel_messaging, call RU API to get parentID
        try {
          this.logger.log(
            `Reservation not found in channel_messaging for thread ${threadId}. Calling RU API...`,
          );
          const parentId = await this.zendeskApiService.fetchThreads(
            Number(threadId),
          );

          if (parentId) {
            reservationId = parentId.toString();
            this.logger.log(
              `Retrieved reservation ${reservationId} (parentID) from RU API for thread ${threadId}`,
            );

            // Insert into channel_messaging for future lookups
            const insertChannelMessagingQuery = `
              INSERT INTO channel_messaging (thread_id, reservation_id, created_at, updated_at)
              VALUES (?, ?, NOW(), NOW())
              ON DUPLICATE KEY UPDATE reservation_id = ?, updated_at = NOW()
            `;
            await this.dataSource.query(insertChannelMessagingQuery, [
              threadIdStr,
              reservationId,
              reservationId,
            ]);
            this.logger.log(
              `Inserted/updated thread ${threadId} with reservation ${reservationId} in channel_messaging`,
            );
          } else {
            this.logger.warn(
              `RU API did not return a parentID for thread ${threadId}`,
            );
          }
        } catch (ruError) {
          this.logger.error(
            `Failed to fetch thread details from RU API for thread ${threadId}:`,
            ruError.message,
          );
          // Continue without reservation_id - we'll only add to contacts if we have one
        }
      }

      // Only proceed if we have a reservation_id
      if (!reservationId) {
        this.logger.warn(
          `Cannot process thread ${threadId}: no reservation_id found. Skipping contact creation.`,
        );
        return {
          reservation_id: null,
          hyatus_user_id: null,
          contact_id: null,
          thread_contact_created: false,
          thread_contact_updated: false,
        };
      }

      // Step 4: Get or determine hyatus_user_id
      if (existingThreadContacts.length > 0) {
        // Thread contact already exists
        contactId = existingThreadContacts[0].id;
        hyatusUserId = existingThreadContacts[0].hyatus_user_id;

        this.logger.log(
          `Thread ${threadId} already exists in contacts with ID ${contactId}, hyatus_user_id: ${hyatusUserId}`,
        );

        // Check if we need to update zendesk_user_ids
        const existingZendeskUserIds = existingThreadContacts[0]
          .zendesk_user_ids
          ? typeof existingThreadContacts[0].zendesk_user_ids === 'string'
            ? JSON.parse(existingThreadContacts[0].zendesk_user_ids)
            : existingThreadContacts[0].zendesk_user_ids
          : [];

        const zendeskUserIdStr = zendeskUserId.toString();
        const needsUpdate =
          existingThreadContacts[0].primary_zendesk_user_id !==
            zendeskUserIdStr ||
          !existingZendeskUserIds.includes(zendeskUserIdStr);

        if (needsUpdate) {
          // Add to zendesk_user_ids if not already present
          const updatedZendeskUserIds = new Set(existingZendeskUserIds);
          updatedZendeskUserIds.add(zendeskUserIdStr);

          const updateContactQuery = `
            UPDATE contacts 
            SET 
              primary_zendesk_user_id = ?,
              zendesk_user_ids = ?
            WHERE id = ?
          `;
          await this.dataSource.query(updateContactQuery, [
            zendeskUserIdStr,
            JSON.stringify(Array.from(updatedZendeskUserIds)),
            contactId,
          ]);
          threadContactUpdated = true;
          this.logger.log(
            `Updated thread contact ${contactId} with Zendesk user ${zendeskUserId}`,
          );
        }
      } else {
        // Thread contact doesn't exist - check if we can get hyatus_user_id from other contacts with this zendesk_user_id
        const zendeskUserContactsQuery = `
          SELECT hyatus_user_id 
          FROM contacts 
          WHERE (
            JSON_CONTAINS(zendesk_user_ids, ?, '$') 
            OR primary_zendesk_user_id = ?
          )
          AND hyatus_user_id IS NOT NULL
          LIMIT 1
        `;
        const zendeskUserContacts = await this.dataSource.query(
          zendeskUserContactsQuery,
          [JSON.stringify(zendeskUserId.toString()), zendeskUserId.toString()],
        );

        if (zendeskUserContacts.length > 0) {
          hyatusUserId = zendeskUserContacts[0].hyatus_user_id;
          this.logger.log(
            `Found hyatus_user_id ${hyatusUserId} from existing contacts for Zendesk user ${zendeskUserId}`,
          );
        } else {
          // Try to get hyatus_user_id from the reservation
          const reservationUserQuery = `
            SELECT user_id 
            FROM reservations 
            WHERE reservation_id = ?
            LIMIT 1
          `;
          const reservationUserResults = await this.dataSource.query(
            reservationUserQuery,
            [reservationId],
          );

          if (
            reservationUserResults.length > 0 &&
            reservationUserResults[0].user_id
          ) {
            hyatusUserId = reservationUserResults[0].user_id.toString();
            this.logger.log(
              `Using hyatus_user_id ${hyatusUserId} from reservation ${reservationId}`,
            );
          } else {
            this.logger.warn(
              `No hyatus_user_id found for thread ${threadId}. Creating contact without hyatus_user_id.`,
            );
          }
        }

        // Create the thread contact
        const insertContactQuery = `
          INSERT INTO contacts (
            type,
            value,
            hyatus_user_id,
            zendesk_user_ids,
            primary_zendesk_user_id,
            name,
            contact_type,
            source_id,
            source_data,
            created_at,
            updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
        `;

        const result = await this.dataSource.query(insertContactQuery, [
          'thread', // Use 'thread' as type for thread contacts
          threadIdStr, // Store thread ID directly in value field
          hyatusUserId,
          JSON.stringify([zendeskUserId.toString()]),
          zendeskUserId.toString(),
          zendeskUserName || `Thread ${threadIdStr}`,
          'zendesk_ticket',
          `zendesk-thread-${threadIdStr}`,
          JSON.stringify({
            thread_id: threadIdStr,
            zendesk_user_id: zendeskUserId,
            reservation_id: reservationId,
            created_from: 'processThreadId',
          }),
        ]);

        contactId = result.insertId;
        threadContactCreated = true;
        this.logger.log(
          `Created thread contact with ID ${contactId} for thread ${threadId}`,
        );
      }

      // Step 5: Link thread contact to reservation in reservation_contacts
      // First verify the reservation exists in our database before trying to link
      if (contactId && reservationId) {
        const reservationExistsQuery = `
          SELECT 1 FROM reservations WHERE reservation_id = ? LIMIT 1
        `;
        const reservationExists = await this.dataSource.query(
          reservationExistsQuery,
          [reservationId],
        );

        if (reservationExists.length > 0) {
          await this.linkThreadContactToReservation(reservationId, contactId);

          // Step 6: Sync thread contact with related email/phone contacts
          await this.syncThreadContactWithRelatedContacts(
            contactId,
            reservationId,
          );
        } else {
          this.logger.warn(
            `Skipping reservation_contacts link: reservation ${reservationId} does not exist in database. Thread contact ${contactId} created but not linked.`,
          );
        }
      }

      return {
        reservation_id: reservationId,
        hyatus_user_id: hyatusUserId,
        contact_id: contactId,
        thread_contact_created: threadContactCreated,
        thread_contact_updated: threadContactUpdated,
      };
    } catch (error) {
      this.logger.error(`Error processing thread ID ${threadId}:`, error);
      throw error;
    }
  }

  /**
   * Link a thread contact to a reservation
   */
  private async linkThreadContactToReservation(
    reservationId: string,
    contactId: number,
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
        // Update is_primary_thread flag
        const updateQuery = `
          UPDATE reservation_contacts 
          SET is_primary_thread = 1
          WHERE reservation_id = ? AND contact_id = ?
        `;
        await this.dataSource.query(updateQuery, [reservationId, contactId]);
        this.logger.log(
          `Updated thread contact link for reservation ${reservationId} and contact ${contactId}`,
        );
      } else {
        // Create new link
        const insertQuery = `
          INSERT INTO reservation_contacts (
            reservation_id,
            contact_id,
            role,
            is_primary_phone,
            is_primary_email,
            is_primary_thread,
            secondary_mapping,
            linked_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, NOW())
        `;
        await this.dataSource.query(insertQuery, [
          reservationId,
          contactId,
          'zendesk_thread',
          0,
          0,
          1, // is_primary_thread
          1, // secondary_mapping (since this is from thread processing)
        ]);
        this.logger.log(
          `Linked thread contact ${contactId} to reservation ${reservationId}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Error linking thread contact to reservation ${reservationId}:`,
        error,
      );
      throw error;
    }
  }

  /**
   * Sync thread contact with related email/phone contacts
   * Ensures thread contacts share the same hyatus_user_id and zendesk_user_ids
   * with their related phone/email contacts from the same reservation
   */
  async syncThreadContactWithRelatedContacts(
    threadContactId: number,
    reservationId: string,
  ): Promise<void> {
    try {
      this.logger.log(
        `Syncing thread contact ${threadContactId} with related contacts for reservation ${reservationId}`,
      );

      // Get the thread contact
      const threadContactQuery = `
        SELECT id, hyatus_user_id, zendesk_user_ids, primary_zendesk_user_id
        FROM contacts
        WHERE id = ? AND type = 'thread'
        LIMIT 1
      `;
      const threadContacts = await this.dataSource.query(threadContactQuery, [
        threadContactId,
      ]);

      if (threadContacts.length === 0) {
        this.logger.warn(
          `Thread contact ${threadContactId} not found or is not a thread type`,
        );
        return;
      }

      const threadContact = threadContacts[0];

      // Get all other contacts (phone/email) for the same reservation
      const relatedContactsQuery = `
        SELECT DISTINCT c.id, c.hyatus_user_id, c.zendesk_user_ids, c.primary_zendesk_user_id, c.type
        FROM contacts c
        INNER JOIN reservation_contacts rc ON c.id = rc.contact_id
        WHERE rc.reservation_id = ? 
        AND c.type IN ('phone', 'email')
        AND c.id != ?
      `;
      const relatedContacts = await this.dataSource.query(
        relatedContactsQuery,
        [reservationId, threadContactId],
      );

      if (relatedContacts.length === 0) {
        this.logger.log(
          `No related phone/email contacts found for reservation ${reservationId}`,
        );
        return;
      }

      // Determine the primary hyatus_user_id to use (no zendesk_user_ids merging)
      let primaryHyatusUserId = threadContact.hyatus_user_id;
      const foundHyatusUserIds = new Set<string>();

      if (threadContact.hyatus_user_id) {
        foundHyatusUserIds.add(threadContact.hyatus_user_id);
      }

      // Collect hyatus_user_ids from related contacts to detect conflicts
      for (const relatedContact of relatedContacts) {
        if (relatedContact.hyatus_user_id) {
          foundHyatusUserIds.add(relatedContact.hyatus_user_id);
        }

        // Use hyatus_user_id from related contact if thread doesn't have one
        if (!primaryHyatusUserId && relatedContact.hyatus_user_id) {
          primaryHyatusUserId = relatedContact.hyatus_user_id;
        }
      }

      // Warn if there are conflicting hyatus_user_ids
      if (foundHyatusUserIds.size > 1) {
        this.logger.warn(
          `Multiple different hyatus_user_ids found for reservation ${reservationId}: ${Array.from(foundHyatusUserIds).join(', ')}. Using: ${primaryHyatusUserId}`,
        );
      }

      // Only update hyatus_user_id - do NOT merge zendesk_user_ids
      // Each contact keeps its own zendesk_user_ids
      if (primaryHyatusUserId) {
        const updateThreadQuery = `
          UPDATE contacts
          SET 
            hyatus_user_id = ?,
            updated_at = NOW()
          WHERE id = ?
        `;
        await this.dataSource.query(updateThreadQuery, [
          primaryHyatusUserId,
          threadContactId,
        ]);

        // Update all related phone/email contacts to share the same hyatus_user_id only
        // Do NOT touch their zendesk_user_ids - each contact keeps its own
        for (const relatedContact of relatedContacts) {
          const updateRelatedQuery = `
            UPDATE contacts
            SET 
              hyatus_user_id = ?,
              updated_at = NOW()
            WHERE id = ?
          `;
          await this.dataSource.query(updateRelatedQuery, [
            primaryHyatusUserId,
            relatedContact.id,
          ]);
        }

        this.logger.log(
          `Synced thread contact ${threadContactId} with ${relatedContacts.length} related contacts. Shared hyatus_user_id: ${primaryHyatusUserId} (zendesk_user_ids kept separate per contact)`,
        );
      } else {
        this.logger.warn(
          `No hyatus_user_id found to sync for reservation ${reservationId}`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Error syncing thread contact ${threadContactId}:`,
        error,
      );
      throw error;
    }
  }

  /**
   * Add a new contact to the database
   */
  async addContact(contactData: {
    type: 'phone' | 'email' | 'thread';
    value: string;
    hyatus_user_id?: string;
    name?: string;
    contact_type?:
      | 'primary_guest'
      | 'additional_guest'
      | 'zendesk_ticket'
      | 'manual';
    source_id?: string;
    source_data?: any;
  }): Promise<ContactRecord> {
    try {
      this.logger.log(
        `Adding new contact: ${contactData.type} - ${contactData.value}`,
      );

      const contact = await this.insertOrUpdateContact({
        type: contactData.type,
        value: contactData.value,
        hyatus_user_id: contactData.hyatus_user_id || null,
        zendesk_user_ids: [],
        primary_zendesk_user_id: null,
        name: contactData.name,
        contact_type: contactData.contact_type || 'manual',
        source_id: contactData.source_id,
        source_data: contactData.source_data,
      });

      if (!contact) {
        throw new Error('Failed to create contact');
      }

      this.logger.log(`Successfully added contact with ID: ${contact.id}`);
      return contact;
    } catch (error) {
      this.logger.error(`Error adding contact:`, error);
      throw error;
    }
  }

  /**
   * Link an existing contact to a reservation
   */
  async linkContactToReservation(
    reservationId: string,
    contactId: number,
    role: string = 'guest',
    isPrimaryPhone: boolean = false,
    isPrimaryEmail: boolean = false,
    secondaryMapping: boolean = false,
  ): Promise<void> {
    try {
      this.logger.log(
        `Linking contact ${contactId} to reservation ${reservationId}`,
      );

      // Verify contact exists
      const contact = await this.dataSource.query(
        'SELECT * FROM contacts WHERE id = ?',
        [contactId],
      );

      if (!contact || contact.length === 0) {
        throw new Error(`Contact with ID ${contactId} not found`);
      }

      // Verify reservation exists
      const reservation = await this.dataSource.query(
        'SELECT * FROM reservations WHERE reservation_id = ?',
        [reservationId],
      );

      if (!reservation || reservation.length === 0) {
        throw new Error(`Reservation with ID ${reservationId} not found`);
      }

      // If setting as primary, remove primary flag from other contacts
      if (isPrimaryPhone) {
        await this.dataSource.query(
          `UPDATE reservation_contacts 
           SET is_primary_phone = 0 
           WHERE reservation_id = ? AND contact_id != ?`,
          [reservationId, contactId],
        );
      }

      if (isPrimaryEmail) {
        await this.dataSource.query(
          `UPDATE reservation_contacts 
           SET is_primary_email = 0 
           WHERE reservation_id = ? AND contact_id != ?`,
          [reservationId, contactId],
        );
      }

      await this.linkContactWithReservation(
        reservationId,
        contactId,
        role,
        isPrimaryPhone,
        isPrimaryEmail,
        secondaryMapping,
      );

      this.logger.log(
        `Successfully linked contact ${contactId} to reservation ${reservationId}`,
      );
    } catch (error) {
      this.logger.error(`Error linking contact to reservation:`, error);
      throw error;
    }
  }

  /**
   * Set a contact as primary for a reservation
   */
  async setPrimaryContact(
    reservationId: string,
    contactId: number,
    type: 'phone' | 'email',
  ): Promise<void> {
    try {
      this.logger.log(
        `Setting contact ${contactId} as primary ${type} for reservation ${reservationId}`,
      );

      // Verify the contact is linked to this reservation
      const existingLink = await this.dataSource.query(
        'SELECT * FROM reservation_contacts WHERE reservation_id = ? AND contact_id = ?',
        [reservationId, contactId],
      );

      if (!existingLink || existingLink.length === 0) {
        throw new Error(
          `Contact ${contactId} is not linked to reservation ${reservationId}`,
        );
      }

      // Verify the contact type matches
      const contact = await this.dataSource.query(
        'SELECT * FROM contacts WHERE id = ?',
        [contactId],
      );

      if (!contact || contact.length === 0) {
        throw new Error(`Contact with ID ${contactId} not found`);
      }

      if (contact[0].type !== type) {
        throw new Error(
          `Contact type mismatch: contact is ${contact[0].type}, but trying to set as primary ${type}`,
        );
      }

      // Remove primary flag from all other contacts of this type
      if (type === 'phone') {
        await this.dataSource.query(
          `UPDATE reservation_contacts 
           SET is_primary_phone = 0 
           WHERE reservation_id = ? AND contact_id != ?`,
          [reservationId, contactId],
        );

        // Set this contact as primary
        await this.dataSource.query(
          `UPDATE reservation_contacts 
           SET is_primary_phone = 1 
           WHERE reservation_id = ? AND contact_id = ?`,
          [reservationId, contactId],
        );
      } else if (type === 'email') {
        await this.dataSource.query(
          `UPDATE reservation_contacts 
           SET is_primary_email = 0 
           WHERE reservation_id = ? AND contact_id != ?`,
          [reservationId, contactId],
        );

        // Set this contact as primary
        await this.dataSource.query(
          `UPDATE reservation_contacts 
           SET is_primary_email = 1 
           WHERE reservation_id = ? AND contact_id = ?`,
          [reservationId, contactId],
        );
      }

      this.logger.log(
        `Successfully set contact ${contactId} as primary ${type} for reservation ${reservationId}`,
      );
    } catch (error) {
      this.logger.error(`Error setting primary contact:`, error);
      throw error;
    }
  }

  /**
   * Unlink a contact from a reservation
   */
  async unlinkContactFromReservation(
    reservationId: string,
    contactId: number,
  ): Promise<void> {
    try {
      this.logger.log(
        `Unlinking contact ${contactId} from reservation ${reservationId}`,
      );

      const result = await this.dataSource.query(
        'DELETE FROM reservation_contacts WHERE reservation_id = ? AND contact_id = ?',
        [reservationId, contactId],
      );

      if (result.affectedRows === 0) {
        throw new Error(
          `No link found between contact ${contactId} and reservation ${reservationId}`,
        );
      }

      this.logger.log(
        `Successfully unlinked contact ${contactId} from reservation ${reservationId}`,
      );
    } catch (error) {
      this.logger.error(`Error unlinking contact from reservation:`, error);
      throw error;
    }
  }

  /**
   * Update contact information
   */
  async updateContact(
    contactId: number,
    updateData: {
      name?: string;
      value?: string;
      hyatus_user_id?: string;
      contact_type?:
        | 'primary_guest'
        | 'additional_guest'
        | 'zendesk_ticket'
        | 'manual';
    },
  ): Promise<ContactRecord> {
    try {
      this.logger.log(`Updating contact ${contactId}`);

      // Verify contact exists
      const existingContact = await this.dataSource.query(
        'SELECT * FROM contacts WHERE id = ?',
        [contactId],
      );

      if (!existingContact || existingContact.length === 0) {
        throw new Error(`Contact with ID ${contactId} not found`);
      }

      const updates: string[] = [];
      const values: any[] = [];

      if (updateData.name !== undefined) {
        updates.push('name = ?');
        values.push(updateData.name);
      }

      if (updateData.value !== undefined) {
        updates.push('value = ?');
        values.push(updateData.value);
      }

      if (updateData.hyatus_user_id !== undefined) {
        updates.push('hyatus_user_id = ?');
        values.push(updateData.hyatus_user_id);
      }

      if (updateData.contact_type !== undefined) {
        updates.push('contact_type = ?');
        values.push(updateData.contact_type);
      }

      if (updates.length === 0) {
        throw new Error('No fields to update');
      }

      updates.push('updated_at = CURRENT_TIMESTAMP');
      values.push(contactId);

      const updateQuery = `
        UPDATE contacts 
        SET ${updates.join(', ')}
        WHERE id = ?
      `;

      await this.dataSource.query(updateQuery, values);

      // Fetch and return the updated contact
      const updatedContact = await this.dataSource.query(
        'SELECT * FROM contacts WHERE id = ?',
        [contactId],
      );

      this.logger.log(`Successfully updated contact ${contactId}`);
      return this.parseContactRecord(updatedContact[0]);
    } catch (error) {
      this.logger.error(`Error updating contact:`, error);
      throw error;
    }
  }

  /**
   * Get all contacts for a reservation with their roles and primary status
   */
  async getReservationContacts(reservationId: string): Promise<any[]> {
    try {
      this.logger.log(`Getting contacts for reservation ${reservationId}`);

      const query = `
        SELECT 
          c.*,
          rc.role,
          rc.is_primary_phone,
          rc.is_primary_email,
          rc.linked_at
        FROM reservation_contacts rc
        JOIN contacts c ON rc.contact_id = c.id
        WHERE rc.reservation_id = ?
        ORDER BY 
          rc.is_primary_email DESC, 
          rc.is_primary_phone DESC, 
          rc.linked_at DESC
      `;

      const contacts = await this.dataSource.query(query, [reservationId]);

      this.logger.log(
        `Found ${contacts.length} contacts for reservation ${reservationId}`,
      );

      return contacts.map((contact) => ({
        ...this.parseContactRecord(contact),
        role: contact.role,
        is_primary_phone: Boolean(contact.is_primary_phone),
        is_primary_email: Boolean(contact.is_primary_email),
        linked_at: contact.linked_at,
      }));
    } catch (error) {
      this.logger.error(`Error getting reservation contacts:`, error);
      throw error;
    }
  }

  /**
   * Get the primary Zendesk user ID for a reservation with fallback logic:
   *
   * When type is specified:
   * - Returns primary contact of that specific type (email/phone/thread)
   *
   * When type is not specified (fallback logic):
   * 1. Find email contact with is_primary_email = true, return its primary_zendesk_user_id
   * 2. If not found, find phone contact with is_primary_phone = true, return its primary_zendesk_user_id
   * 3. If not found, find thread contact with is_primary_thread = true, return its primary_zendesk_user_id
   * 4. If not found, return primary_zendesk_user_id of first email contact
   * 5. If not found, return primary_zendesk_user_id of first phone contact
   * 6. If not found, return primary_zendesk_user_id of first thread contact
   * 7. If still not found, return null
   */
  async getPrimaryZendeskUserIdForReservation(
    reservationId: string,
    type?: 'email' | 'phone' | 'thread',
  ): Promise<{
    zendesk_user_id: string | null;
    source:
      | 'primary_email'
      | 'primary_phone'
      | 'primary_thread'
      | 'email'
      | 'phone'
      | 'thread'
      | 'none';
    contact_id?: number;
    contact_value?: string;
    secondary_zendesk_user_ids: string[];
  }> {
    try {
      this.logger.log(
        `Getting primary Zendesk user ID for reservation ${reservationId}`,
      );

      // Get all contacts for the reservation
      const query = `
        SELECT 
          c.id,
          c.type,
          c.value,
          c.primary_zendesk_user_id,
          rc.is_primary_phone,
          rc.is_primary_email,
          rc.is_primary_thread
        FROM reservation_contacts rc
        JOIN contacts c ON rc.contact_id = c.id
        WHERE rc.reservation_id = ?
        ORDER BY 
          rc.is_primary_email DESC, 
          rc.is_primary_phone DESC,
          rc.is_primary_thread DESC,
          rc.linked_at DESC
      `;

      const contacts = await this.dataSource.query(query, [reservationId]);

      if (!contacts || contacts.length === 0) {
        this.logger.warn(`No contacts found for reservation ${reservationId}`);
        return {
          zendesk_user_id: null,
          source: 'none',
          secondary_zendesk_user_ids: [],
        };
      }

      // If type is specified, return primary contact of that type only
      if (type) {
        const primaryField = `is_primary_${type}`;
        const primaryContact = contacts.find(
          (c) => c.type === type && c[primaryField] === 1,
        );

        if (primaryContact?.primary_zendesk_user_id) {
          this.logger.log(
            `Found primary ${type} contact with Zendesk user ID: ${primaryContact.primary_zendesk_user_id}`,
          );
          const getSecondaryZendeskUserIds = (
            primaryZendeskUserId: string | null,
          ): string[] => {
            const allZendeskUserIds = new Set<string>();
            contacts.forEach((contact) => {
              if (contact.primary_zendesk_user_id) {
                allZendeskUserIds.add(contact.primary_zendesk_user_id);
              }
            });

            // Remove the primary one
            if (primaryZendeskUserId) {
              allZendeskUserIds.delete(primaryZendeskUserId);
            }

            return Array.from(allZendeskUserIds);
          };

          return {
            zendesk_user_id: primaryContact.primary_zendesk_user_id,
            source: `primary_${type}` as
              | 'primary_email'
              | 'primary_phone'
              | 'primary_thread',
            contact_id: primaryContact.id,
            contact_value: primaryContact.value,
            secondary_zendesk_user_ids: getSecondaryZendeskUserIds(
              primaryContact.primary_zendesk_user_id,
            ),
          };
        }

        // No primary contact of the specified type found
        this.logger.warn(
          `No primary ${type} contact found for reservation ${reservationId}`,
        );
        return {
          zendesk_user_id: null,
          source: 'none',
          secondary_zendesk_user_ids: [],
        };
      }

      // Helper function to get all unique Zendesk user IDs except the primary one
      const getSecondaryZendeskUserIds = (
        primaryZendeskUserId: string | null,
      ): string[] => {
        const allZendeskUserIds = new Set<string>();
        contacts.forEach((contact) => {
          if (contact.primary_zendesk_user_id) {
            allZendeskUserIds.add(contact.primary_zendesk_user_id);
          }
        });

        // Remove the primary one
        if (primaryZendeskUserId) {
          allZendeskUserIds.delete(primaryZendeskUserId);
        }

        return Array.from(allZendeskUserIds);
      };

      // 1. Try to find email with is_primary_email = true
      const primaryEmail = contacts.find(
        (c) => c.type === 'email' && c.is_primary_email === 1,
      );
      if (primaryEmail?.primary_zendesk_user_id) {
        this.logger.log(
          `Found primary email contact with Zendesk user ID: ${primaryEmail.primary_zendesk_user_id}`,
        );
        return {
          zendesk_user_id: primaryEmail.primary_zendesk_user_id,
          source: 'primary_email',
          contact_id: primaryEmail.id,
          contact_value: primaryEmail.value,
          secondary_zendesk_user_ids: getSecondaryZendeskUserIds(
            primaryEmail.primary_zendesk_user_id,
          ),
        };
      }

      // 2. Try to find phone with is_primary_phone = true
      const primaryPhone = contacts.find(
        (c) => c.type === 'phone' && c.is_primary_phone === 1,
      );
      if (primaryPhone?.primary_zendesk_user_id) {
        this.logger.log(
          `Found primary phone contact with Zendesk user ID: ${primaryPhone.primary_zendesk_user_id}`,
        );
        return {
          zendesk_user_id: primaryPhone.primary_zendesk_user_id,
          source: 'primary_phone',
          contact_id: primaryPhone.id,
          contact_value: primaryPhone.value,
          secondary_zendesk_user_ids: getSecondaryZendeskUserIds(
            primaryPhone.primary_zendesk_user_id,
          ),
        };
      }

      // 3. Try to find thread with is_primary_thread = true
      const primaryThread = contacts.find(
        (c) => c.type === 'thread' && c.is_primary_thread === 1,
      );
      if (primaryThread?.primary_zendesk_user_id) {
        this.logger.log(
          `Found primary thread contact with Zendesk user ID: ${primaryThread.primary_zendesk_user_id}`,
        );
        return {
          zendesk_user_id: primaryThread.primary_zendesk_user_id,
          source: 'primary_thread',
          contact_id: primaryThread.id,
          contact_value: primaryThread.value,
          secondary_zendesk_user_ids: getSecondaryZendeskUserIds(
            primaryThread.primary_zendesk_user_id,
          ),
        };
      }

      // 4. Try to find any email with zendesk_user_id
      const anyEmail = contacts.find(
        (c) => c.type === 'email' && c.primary_zendesk_user_id,
      );
      if (anyEmail?.primary_zendesk_user_id) {
        this.logger.log(
          `Found email contact with Zendesk user ID: ${anyEmail.primary_zendesk_user_id}`,
        );
        return {
          zendesk_user_id: anyEmail.primary_zendesk_user_id,
          source: 'email',
          contact_id: anyEmail.id,
          contact_value: anyEmail.value,
          secondary_zendesk_user_ids: getSecondaryZendeskUserIds(
            anyEmail.primary_zendesk_user_id,
          ),
        };
      }

      // 5. Try to find any phone with zendesk_user_id
      const anyPhone = contacts.find(
        (c) => c.type === 'phone' && c.primary_zendesk_user_id,
      );
      if (anyPhone?.primary_zendesk_user_id) {
        this.logger.log(
          `Found phone contact with Zendesk user ID: ${anyPhone.primary_zendesk_user_id}`,
        );
        return {
          zendesk_user_id: anyPhone.primary_zendesk_user_id,
          source: 'phone',
          contact_id: anyPhone.id,
          contact_value: anyPhone.value,
          secondary_zendesk_user_ids: getSecondaryZendeskUserIds(
            anyPhone.primary_zendesk_user_id,
          ),
        };
      }

      // 6. Try to find any thread with zendesk_user_id
      const anyThread = contacts.find(
        (c) => c.type === 'thread' && c.primary_zendesk_user_id,
      );
      if (anyThread?.primary_zendesk_user_id) {
        this.logger.log(
          `Found thread contact with Zendesk user ID: ${anyThread.primary_zendesk_user_id}`,
        );
        return {
          zendesk_user_id: anyThread.primary_zendesk_user_id,
          source: 'thread',
          contact_id: anyThread.id,
          contact_value: anyThread.value,
          secondary_zendesk_user_ids: getSecondaryZendeskUserIds(
            anyThread.primary_zendesk_user_id,
          ),
        };
      }

      // 7. No contact with zendesk_user_id found - create one as fallback
      this.logger.warn(
        `No contact with Zendesk user ID found for reservation ${reservationId}, creating Zendesk user as fallback`,
      );

      // Get email and phone from contacts to create Zendesk user
      const emailContact = contacts.find((c) => c.type === 'email');
      const phoneContact = contacts.find((c) => c.type === 'phone');

      if (!emailContact && !phoneContact) {
        this.logger.error(
          `No email or phone contacts found for reservation ${reservationId}, cannot create Zendesk user`,
        );
        return {
          zendesk_user_id: null,
          source: 'none',
          secondary_zendesk_user_ids: [],
        };
      }

      // Get reservation details for name
      const reservationQuery = `
        SELECT name, sur_name 
        FROM reservations 
        WHERE reservation_id = ?
        LIMIT 1
      `;
      const reservations = await this.dataSource.query(reservationQuery, [
        reservationId,
      ]);

      const guestName =
        reservations.length > 0
          ? `${reservations[0].name || ''} ${reservations[0].sur_name || ''}`.trim() ||
            'Unknown Guest'
          : 'Unknown Guest';

      // Create Zendesk user
      const zendeskUserInfo = await this.searchOrCreateZendeskUser(
        emailContact?.value,
        phoneContact?.value,
        guestName,
      );

      if (!zendeskUserInfo) {
        this.logger.error(
          `Failed to create Zendesk user for reservation ${reservationId}`,
        );
        return {
          zendesk_user_id: null,
          source: 'none',
          secondary_zendesk_user_ids: [],
        };
      }

      this.logger.log(
        `Created Zendesk user ${zendeskUserInfo.id} for reservation ${reservationId}`,
      );

      // Update all contacts with the new Zendesk user ID
      for (const contact of contacts) {
        await this.dataSource.query(
          `UPDATE contacts 
           SET zendesk_user_ids = ?, 
               primary_zendesk_user_id = ?,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`,
          [
            JSON.stringify([zendeskUserInfo.id.toString()]),
            zendeskUserInfo.id.toString(),
            contact.id,
          ],
        );
      }

      // Determine source based on which contact was used
      let source: 'email' | 'phone' = 'email';
      let contactId = emailContact?.id;
      let contactValue = emailContact?.value;

      if (!emailContact && phoneContact) {
        source = 'phone';
        contactId = phoneContact.id;
        contactValue = phoneContact.value;
      }

      return {
        zendesk_user_id: zendeskUserInfo.id.toString(),
        source: source,
        contact_id: contactId,
        contact_value: contactValue,
        secondary_zendesk_user_ids: [],
      };
    } catch (error) {
      this.logger.error(
        `Error getting primary Zendesk user ID for reservation:`,
        error,
      );
      throw error;
    }
  }

  /**
   * Add a new contact and immediately link it to a reservation
   */
  async addAndLinkContact(
    reservationId: string,
    contactData: {
      type: 'phone' | 'email' | 'thread';
      value: string;
      hyatus_user_id?: string;
      name?: string;
      contact_type?:
        | 'primary_guest'
        | 'additional_guest'
        | 'zendesk_ticket'
        | 'manual';
      source_id?: string;
      source_data?: any;
    },
    linkOptions: {
      role?: string;
      is_primary_phone?: boolean;
      is_primary_email?: boolean;
      secondary_mapping?: boolean;
    } = {},
  ): Promise<ContactRecord> {
    try {
      this.logger.log(
        `Adding and linking new contact to reservation ${reservationId}`,
      );

      // Add the contact
      const contact = await this.addContact(contactData);

      // Link to reservation
      await this.linkContactToReservation(
        reservationId,
        contact.id,
        linkOptions.role || 'guest',
        linkOptions.is_primary_phone || false,
        linkOptions.is_primary_email || false,
        linkOptions.secondary_mapping || false,
      );

      this.logger.log(
        `Successfully added and linked contact ${contact.id} to reservation ${reservationId}`,
      );

      return contact;
    } catch (error) {
      this.logger.error(`Error adding and linking contact:`, error);
      throw error;
    }
  }

  /**
   * Get or create Zendesk user ID for a hyatus user
   *
   * This method ensures all contacts for a hyatus_user_id share the same Zendesk user ID.
   * It follows this logic:
   * 1. Check if any existing contacts for this hyatus_user_id already have a Zendesk user ID
   * 2. If yes, return those IDs and optionally update all other contacts to use them
   * 3. If no, search or create a Zendesk user using the provided email/phone/name
   * 4. Update all existing contacts with the new Zendesk user ID
   *
   * @param hyatusUserId - The hyatus user ID to get/create Zendesk user for
   * @param email - Email to use for search/creation
   * @param phone - Phone to use for search/creation
   * @param name - Name to use for creation
   * @param updateExistingContacts - Whether to update all existing contacts with the Zendesk user ID
   * @returns Object containing zendesk_user_ids array and primary_zendesk_user_id, or null if failed
   */
  private async getOrCreateZendeskUserForHyatusUser(
    hyatusUserId: string | undefined,
    email?: string,
    phone?: string,
    name?: string,
    updateExistingContacts: boolean = true,
  ): Promise<{
    zendesk_user_ids: string[];
    primary_zendesk_user_id: string | null;
  } | null> {
    try {
      // If no hyatus_user_id, we can't check for existing contacts
      if (!hyatusUserId) {
        // Just search or create Zendesk user
        const zendeskUserInfo = await this.searchOrCreateZendeskUser(
          email,
          phone,
          name,
        );
        if (zendeskUserInfo) {
          return {
            zendesk_user_ids: [zendeskUserInfo.id.toString()],
            primary_zendesk_user_id: zendeskUserInfo.id.toString(),
          };
        }
        return null;
      }

      // Check if any existing contacts for this hyatus_user_id have Zendesk user IDs
      const existingContacts =
        await this.getContactsByHyatusUserId(hyatusUserId);

      // Find a contact that has Zendesk user IDs and is not marked to ignore
      const contactWithZendeskId = existingContacts.find(
        (c) =>
          !c.ignore_contact &&
          c.zendesk_user_ids &&
          c.zendesk_user_ids.length > 0 &&
          c.primary_zendesk_user_id,
      );

      if (contactWithZendeskId) {
        this.logger.log(
          `Found existing Zendesk user ID ${contactWithZendeskId.primary_zendesk_user_id} for hyatus user ${hyatusUserId}`,
        );

        // Return existing Zendesk user IDs
        return {
          zendesk_user_ids: contactWithZendeskId.zendesk_user_ids || [],
          primary_zendesk_user_id:
            contactWithZendeskId.primary_zendesk_user_id || null,
        };
      }

      // No existing Zendesk user ID found, search or create one
      this.logger.log(
        `No Zendesk user ID found for hyatus user ${hyatusUserId}, searching or creating`,
      );

      const zendeskUserInfo = await this.searchOrCreateZendeskUser(
        email,
        phone,
        name || 'Unknown',
      );

      if (!zendeskUserInfo) {
        this.logger.warn(
          `Failed to search or create Zendesk user for hyatus user ${hyatusUserId}`,
        );
        return null;
      }

      this.logger.log(
        `Found or created Zendesk user ${zendeskUserInfo.id} for hyatus user ${hyatusUserId}`,
      );

      const result = {
        zendesk_user_ids: [zendeskUserInfo.id.toString()],
        primary_zendesk_user_id: zendeskUserInfo.id.toString(),
      };

      // Update all existing contacts for this hyatus_user_id with the Zendesk user ID
      // Skip contacts marked to ignore
      if (updateExistingContacts && existingContacts.length > 0) {
        const contactsToUpdate = existingContacts.filter(c => !c.ignore_contact);
        this.logger.log(
          `Updating ${contactsToUpdate.length} existing contacts with Zendesk user ID ${zendeskUserInfo.id}`,
        );

        for (const contact of contactsToUpdate) {
          await this.dataSource.query(
            `UPDATE contacts 
             SET zendesk_user_ids = ?, 
                 primary_zendesk_user_id = ? 
             WHERE id = ?`,
            [
              JSON.stringify([zendeskUserInfo.id.toString()]),
              zendeskUserInfo.id.toString(),
              contact.id,
            ],
          );
        }
      }

      return result;
    } catch (error) {
      this.logger.error(
        `Error getting or creating Zendesk user for hyatus user ${hyatusUserId}:`,
        error,
      );
      return null;
    }
  }

  /**
   * Check if an email is a placeholder email that should not be sent to Zendesk
   * @param email - Email to check
   * @returns true if email is a placeholder
   */
  private isPlaceholderEmail(email: string | undefined): boolean {
    if (!email) return false;
    // Normalize email to lowercase for consistent checking
    const normalizedEmail = email.toLowerCase().trim();
    // Match patterns like:
    // - guest.unknown_email+123@hyatus.com
    // - guest.unknown+123@hyatus.com
    return /guest\.unknown(_email)?\+.+@hyatus\.com/.test(normalizedEmail);
  }

  /**
   * Search or create a Zendesk user for a contact
   * Implements the logic from Python's search_create_zendesk_user function
   *
   * Rules:
   * - Search Zendesk by email first (with retry logic), then by phone
   * - If found, return the Zendesk user
   * - If not found, create a new Zendesk user with the provided contacts
   * - Cannot add multiple contacts of same type to one Zendesk user
   * - Exception: placeholder emails like "guest.unknown+{{id}}@hyatus.com" can be replaced
   *
   * @param email - Email to search/create with
   * @param phone - Phone to search/create with
   * @param name - Name for the user (defaults to "Unknown")
   * @returns Zendesk user or null if creation failed
   */
  private async searchOrCreateZendeskUser(
    email?: string,
    phone?: string,
    name?: string,
  ): Promise<{ id: number; email?: string; phone?: string } | null> {
    try {
      // Normalize email to lowercase for consistency
      if (email) {
        email = email.toLowerCase().trim();
      }

      this.logger.log(
        `Searching or creating Zendesk user - email: ${email}, phone: ${phone}, name: ${name}`,
      );

      // Don't attempt to create Zendesk user with placeholder emails
      if (this.isPlaceholderEmail(email)) {
        this.logger.log(
          `Skipping Zendesk user creation for placeholder email: ${email}`,
        );
        // If we have a valid phone, try to search/create by phone only
        if (!phone || !isValidPhone(phone)) {
          return null;
        }
        // Reset email to undefined so we don't try to use it
        email = undefined;
      }

      let zendeskUser = null;

      // First, try to search by email with retry logic (solving for recently created users)
      if (email && isValidEmail(email)) {
        this.logger.log(`Searching Zendesk by email: ${email}`);
        zendeskUser = await this.zendeskApiService.searchZendeskUserWithRetry(
          email,
          4,
          2000,
        );
      }

      // If not found by email, try searching by phone
      if (!zendeskUser && phone && isValidPhone(phone)) {
        this.logger.log(`Searching Zendesk by phone: ${phone}`);
        zendeskUser = await this.zendeskApiService.searchZendeskUser(phone);
      }

      // If user found in Zendesk
      if (zendeskUser) {
        this.logger.log(
          `Found existing Zendesk user ${zendeskUser.id} for contact`,
        );

        // Check if we need to add/update email or phone on this Zendesk user
        const needsEmailUpdate =
          email && isValidEmail(email) && zendeskUser.email !== email;
        const needsPhoneUpdate =
          phone && isValidPhone(phone) && zendeskUser.phone !== phone;

        // Check if existing email is a placeholder that can be replaced
        const isPlaceholder = this.isPlaceholderEmail(zendeskUser.email);

        // Check if Zendesk user already has both email and phone
        const hasRealEmail = zendeskUser.email && !isPlaceholder;
        const hasPhone = zendeskUser.phone;

        // If the user already has both real email and phone, create a NEW Zendesk user
        // Exception: If existing email is a placeholder, we can replace it
        if (
          hasRealEmail &&
          hasPhone &&
          (needsEmailUpdate || needsPhoneUpdate)
        ) {
          this.logger.log(
            `Zendesk user ${zendeskUser.id} already has both email (${zendeskUser.email}) and phone (${zendeskUser.phone}), creating new Zendesk user`,
          );

          try {
            const newUser = await this.zendeskApiService.createZendeskUser({
              name: name || 'Unknown',
              email: email || undefined,
              phone: phone || undefined,
            });
            this.logger.log(
              `Created new Zendesk user ${newUser.id} because existing user had both contacts`,
            );
            return {
              id: newUser.id,
              email: newUser.email,
              phone: newUser.phone,
            };
          } catch (createError) {
            this.logger.error(
              `Failed to create new Zendesk user for email: ${email}, phone: ${phone}`,
              createError,
            );
            throw createError;
          }
        }

        if (needsEmailUpdate || needsPhoneUpdate) {
          const updates: { email?: string; phone?: string } = {};

          // Handle email update
          if (needsEmailUpdate) {
            if (!zendeskUser.email || isPlaceholder) {
              // No existing email or placeholder email - safe to add/replace
              updates.email = email;
              this.logger.log(
                `Will update Zendesk user ${zendeskUser.id} with email: ${email}${isPlaceholder ? ' (replacing placeholder)' : ''}`,
              );
            } else {
              // Zendesk user already has a real email that's different
              // Need to create a new Zendesk user for this email
              this.logger.log(
                `Zendesk user ${zendeskUser.id} already has email ${zendeskUser.email}, creating new user for ${email}`,
              );
              try {
                const newUser = await this.zendeskApiService.createZendeskUser({
                  name: name || 'Unknown',
                  email: email,
                  phone: phone || undefined,
                });
                return {
                  id: newUser.id,
                  email: newUser.email,
                  phone: newUser.phone,
                };
              } catch (createError) {
                this.logger.error(
                  `Failed to create new Zendesk user for email ${email} (existing user ${zendeskUser.id} has different email ${zendeskUser.email})`,
                  createError,
                );
                throw createError;
              }
            }
          }

          // Handle phone update (only if we're not creating a new user)
          if (needsPhoneUpdate && !zendeskUser.phone) {
            updates.phone = phone;
            this.logger.log(
              `Will update Zendesk user ${zendeskUser.id} with phone: ${phone}`,
            );
          }

          // Apply updates if any
          if (Object.keys(updates).length > 0) {
            try {
              const updatedUser =
                await this.zendeskApiService.updateZendeskUser(
                  zendeskUser.id,
                  updates,
                );
              return {
                id: updatedUser.id,
                email: updatedUser.email,
                phone: updatedUser.phone,
              };
            } catch (updateError) {
              this.logger.error(
                `Failed to update Zendesk user ${zendeskUser.id} with updates: ${JSON.stringify(updates)}`,
                updateError,
              );
              throw updateError;
            }
          }
        }

        return {
          id: zendeskUser.id,
          email: zendeskUser.email,
          phone: zendeskUser.phone,
        };
      }

      // No existing Zendesk user found, create a new one
      this.logger.log(
        `No Zendesk user found, creating new user for email: ${email}, phone: ${phone}`,
      );

      try {
        const newUser = await this.zendeskApiService.createZendeskUser({
          name: name || 'Unknown',
          email: email,
          phone: phone,
        });

        this.logger.log(`Created new Zendesk user with ID: ${newUser.id}`);

        return {
          id: newUser.id,
          email: newUser.email,
          phone: newUser.phone,
        };
      } catch (createError) {
        this.logger.error(
          `Failed to create new Zendesk user for email: ${email}, phone: ${phone}, name: ${name}`,
          createError,
        );
        throw createError;
      }
    } catch (error) {
      this.logger.error(
        `Error searching or creating Zendesk user - email: ${email}, phone: ${phone}:`,
        error,
      );
      // Return null instead of throwing to allow the process to continue
      return null;
    }
  }

  /**
   * Helper method to create detailed logs for getOrCreateUserByContact
   */
  private async createContactLog(
    pid: string,
    message: string,
    level: number = 1,
    status: LogStatus = LogStatus.Info,
    eventType: string,
    additionalData?: any,
  ) {
    try {
      await this.logModel.create({
        type: LogTypes.ZendeskContact,
        level,
        log: message,
        pid,
        status,
        eventType,
        ...additionalData,
      });
    } catch (logError) {
      // Don't throw error if logging fails, just log to console
      console.error('Failed to create contact log:', logError);
    }
  }

  async getOrCreateUserByContact(contactInfo: {
    email?: string;
    phone?: string;
    threadId?: string;
    name?: string;
    sur_name?: string;
  }): Promise<{
    hyatus_user_id: string;
    created: boolean;
    message: string;
    contacts_created?: ContactRecord[];
    zendesk_user_ids?: string[];
    primary_zendesk_user_id?: string;
  }> {
    // Generate unique ID for this operation
    const operationId = randomUUID();
    const startTime = Date.now();
    const eventType = 'getOrCreateUserByContact';

    try {
      // Normalize email to lowercase for consistency
      if (contactInfo.email) {
        contactInfo.email = contactInfo.email.toLowerCase().trim();
      }

      // Combine name and sur_name for full name
      const fullName =
        [contactInfo.name, contactInfo.sur_name]
          .filter(Boolean)
          .join(' ')
          .trim() || undefined;

      // Initial log
      await this.createContactLog(
        operationId,
        `[START] Getting or creating user by contact`,
        1,
        LogStatus.Info,
        eventType,
        {
          email: contactInfo.email || 'N/A',
          reservationId:
            contactInfo.email || contactInfo.phone || contactInfo.threadId,
        },
      );

      await this.createContactLog(
        operationId,
        `[INPUT] Payload: email=${contactInfo.email || 'N/A'}, phone=${contactInfo.phone || 'N/A'}, threadId=${contactInfo.threadId || 'N/A'}, name=${fullName || 'N/A'}`,
        2,
        LogStatus.Info,
        eventType,
        {
          email: contactInfo.email || 'N/A',
        },
      );

      this.logger.log(
        `[${operationId}] Getting or creating user by contact - email: ${contactInfo.email}, phone: ${contactInfo.phone}, threadId: ${contactInfo.threadId}, name: ${fullName}`,
      );

      // First try to find existing user
      await this.createContactLog(
        operationId,
        `[SEARCH] Searching for existing Hyatus user by contact`,
        2,
        LogStatus.Info,
        eventType,
      );

      const existingUserId = await this.findHyatusUserByContact(
        contactInfo.email,
        contactInfo.phone,
        contactInfo.threadId,
      );

      if (existingUserId) {
        await this.createContactLog(
          operationId,
          `[FOUND] Found existing hyatus_user_id: ${existingUserId}`,
          2,
          LogStatus.Success,
          eventType,
        );

        this.logger.log(
          `[${operationId}] Found existing hyatus_user_id ${existingUserId} for contact`,
        );

        // If already existing check if both phone and email are present
        // If one is not present then create the missing one with same hyatus user id and zendesk user ids
        await this.createContactLog(
          operationId,
          `[CHECK] Fetching existing contacts for user ${existingUserId}`,
          3,
          LogStatus.Info,
          eventType,
        );

        const existingContacts =
          await this.getContactsByHyatusUserId(existingUserId);

        // Filter out ignored contacts - they should not be used for reference or updates
        const nonIgnoredContacts = existingContacts.filter(c => !c.ignore_contact);

        await this.createContactLog(
          operationId,
          `[CHECK] Found ${existingContacts.length} existing contact(s) for user ${existingUserId} (${nonIgnoredContacts.length} non-ignored)`,
          3,
          LogStatus.Info,
          eventType,
        );

        // Get an existing non-ignored contact to copy zendesk info from
        const referenceContact = nonIgnoredContacts[0];

        // Handle edge case where no contacts exist for the user (data inconsistency)
        if (!referenceContact) {
          await this.createContactLog(
            operationId,
            `[WARNING] No contacts found for existing hyatus_user_id ${existingUserId}. Data inconsistency detected.`,
            3,
            LogStatus.Warning,
            eventType,
          );

          this.logger.warn(
            `[${operationId}] No contacts found for existing hyatus_user_id ${existingUserId}. This indicates a data inconsistency.`,
          );
          // Fall through to create new user logic below
          // by continuing execution as if no existing user was found
        }

        const hasEmail = nonIgnoredContacts.some((c) => c.type === 'email');
        const hasPhone = nonIgnoredContacts.some((c) => c.type === 'phone');
        const hasThread = nonIgnoredContacts.some((c) => c.type === 'thread');

        await this.createContactLog(
          operationId,
          `[CHECK] Contact types (non-ignored) - Email: ${hasEmail}, Phone: ${hasPhone}, Thread: ${hasThread}`,
          3,
          LogStatus.Info,
          eventType,
        );

        // Check if existing non-ignored contacts have Zendesk user IDs
        const hasZendeskUserId = nonIgnoredContacts.some(
          (c) =>
            c.zendesk_user_ids &&
            c.zendesk_user_ids.length > 0 &&
            c.primary_zendesk_user_id,
        );

        await this.createContactLog(
          operationId,
          `[ZENDESK] Existing contacts ${hasZendeskUserId ? 'have' : 'do not have'} Zendesk user IDs`,
          3,
          LogStatus.Info,
          eventType,
        );

        let zendeskUserInfo: {
          id: number;
          email?: string;
          phone?: string;
        } | null = null;

        // Always verify Zendesk user exists, even if we have an ID stored
        await this.createContactLog(
          operationId,
          `[ZENDESK] ${hasZendeskUserId ? 'Verifying' : 'Creating'} Zendesk user for existing hyatus user ${existingUserId}`,
          3,
          LogStatus.Info,
          eventType,
        );

        this.logger.log(
          `[${operationId}] Verifying Zendesk user ${hasZendeskUserId ? 'exists' : 'and creating if needed'} for existing hyatus user ${existingUserId}`,
        );

        zendeskUserInfo = await this.searchOrCreateZendeskUser(
          contactInfo.email,
          contactInfo.phone,
          fullName || (referenceContact ? referenceContact.name : undefined),
        );

        if (zendeskUserInfo) {
          await this.createContactLog(
            operationId,
            `[ZENDESK] Successfully obtained Zendesk user ${zendeskUserInfo.id} (email: ${zendeskUserInfo.email || 'N/A'}, phone: ${zendeskUserInfo.phone || 'N/A'})`,
            3,
            LogStatus.Success,
            eventType,
          );
        } else {
          await this.createContactLog(
            operationId,
            `[ZENDESK] Failed to obtain Zendesk user`,
            3,
            LogStatus.Warning,
            eventType,
          );
        }

        if (zendeskUserInfo) {
          const existingZendeskId = referenceContact?.primary_zendesk_user_id;
          const isZendeskIdDifferent =
            !existingZendeskId ||
            existingZendeskId !== zendeskUserInfo.id.toString();

          if (!hasZendeskUserId || isZendeskIdDifferent) {
            await this.createContactLog(
              operationId,
              `[UPDATE] ${!hasZendeskUserId ? 'Adding' : 'Updating'} Zendesk user ${zendeskUserInfo.id} for ${nonIgnoredContacts.length} non-ignored contact(s)`,
              4,
              LogStatus.Info,
              eventType,
            );

            this.logger.log(
              `[${operationId}] ${!hasZendeskUserId ? 'Adding' : 'Updating'} Zendesk user ${zendeskUserInfo.id} for existing hyatus user ${existingUserId} (skipping ${existingContacts.length - nonIgnoredContacts.length} ignored contacts)`,
            );

            // Update only non-ignored existing contacts with the verified/corrected Zendesk user ID
            for (const contact of nonIgnoredContacts) {
              await this.dataSource.query(
                `UPDATE contacts 
                 SET zendesk_user_ids = ?, 
                     primary_zendesk_user_id = ? 
                 WHERE id = ?`,
                [
                  JSON.stringify([zendeskUserInfo.id.toString()]),
                  zendeskUserInfo.id.toString(),
                  contact.id,
                ],
              );
            }

            await this.createContactLog(
              operationId,
              `[UPDATE] Successfully updated ${nonIgnoredContacts.length} contact(s) with Zendesk user ${zendeskUserInfo.id}`,
              4,
              LogStatus.Success,
              eventType,
            );
          } else {
            await this.createContactLog(
              operationId,
              `[VERIFY] Zendesk user ${zendeskUserInfo.id} verified for existing hyatus user ${existingUserId}`,
              4,
              LogStatus.Success,
              eventType,
            );

            this.logger.log(
              `[${operationId}] Zendesk user ${zendeskUserInfo.id} verified for existing hyatus user ${existingUserId}`,
            );
          }
        }

        const createdContacts: ContactRecord[] = [];

        // Determine zendesk info to use for new contacts
        const zendeskUserIds = zendeskUserInfo
          ? [zendeskUserInfo.id.toString()]
          : referenceContact?.zendesk_user_ids || [];
        const primaryZendeskUserId = zendeskUserInfo
          ? zendeskUserInfo.id.toString()
          : referenceContact?.primary_zendesk_user_id || null;

        // If email was provided but user doesn't have an email contact, create it
        if (contactInfo.email && !hasEmail) {
          await this.createContactLog(
            operationId,
            `[CREATE] Creating missing email contact for existing user ${existingUserId}`,
            4,
            LogStatus.Info,
            eventType,
          );

          this.logger.log(
            `[${operationId}] Creating missing email contact for existing user ${existingUserId}`,
          );

          // Check if we need to search or create Zendesk user specifically for this email
          let emailZendeskInfo = zendeskUserInfo;
          if (!emailZendeskInfo) {
            emailZendeskInfo = await this.searchOrCreateZendeskUser(
              contactInfo.email,
              undefined,
              fullName || referenceContact?.name,
            );
          }

          const emailContact = await this.insertOrUpdateContact({
            type: 'email',
            value: contactInfo.email,
            hyatus_user_id: existingUserId,
            zendesk_user_ids: emailZendeskInfo
              ? [emailZendeskInfo.id.toString()]
              : zendeskUserIds,
            primary_zendesk_user_id: emailZendeskInfo
              ? emailZendeskInfo.id.toString()
              : primaryZendeskUserId,
            name: fullName || referenceContact?.name,
            contact_type: 'manual',
            source_id: `manual-user-${existingUserId}`,
            source_data: {
              hyatus_user_id: existingUserId,
              created_from: 'getOrCreateUserByContact',
              copied_zendesk_info_from_contact_id: referenceContact?.id,
              zendesk_user_created: !!emailZendeskInfo,
            },
          });
          if (emailContact) {
            createdContacts.push(emailContact);
            await this.createContactLog(
              operationId,
              `[CREATE] Successfully created email contact (ID: ${emailContact.id}) for user ${existingUserId}`,
              4,
              LogStatus.Success,
              eventType,
            );
          }
        }

        // If phone was provided but user doesn't have a phone contact, create it
        if (contactInfo.phone && !hasPhone) {
          await this.createContactLog(
            operationId,
            `[CREATE] Creating missing phone contact for existing user ${existingUserId}`,
            4,
            LogStatus.Info,
            eventType,
          );

          this.logger.log(
            `[${operationId}] Creating missing phone contact for existing user ${existingUserId}`,
          );

          // Check if we need to search or create Zendesk user specifically for this phone
          let phoneZendeskInfo = zendeskUserInfo;
          if (!phoneZendeskInfo) {
            phoneZendeskInfo = await this.searchOrCreateZendeskUser(
              undefined,
              contactInfo.phone,
              fullName || referenceContact?.name,
            );
          }

          const phoneContact = await this.insertOrUpdateContact({
            type: 'phone',
            value: contactInfo.phone,
            hyatus_user_id: existingUserId,
            zendesk_user_ids: phoneZendeskInfo
              ? [phoneZendeskInfo.id.toString()]
              : zendeskUserIds,
            primary_zendesk_user_id: phoneZendeskInfo
              ? phoneZendeskInfo.id.toString()
              : primaryZendeskUserId,
            name: fullName || referenceContact?.name,
            contact_type: 'manual',
            source_id: `manual-user-${existingUserId}`,
            source_data: {
              hyatus_user_id: existingUserId,
              created_from: 'getOrCreateUserByContact',
              copied_zendesk_info_from_contact_id: referenceContact?.id,
              zendesk_user_created: !!phoneZendeskInfo,
            },
          });
          if (phoneContact) {
            createdContacts.push(phoneContact);
            await this.createContactLog(
              operationId,
              `[CREATE] Successfully created phone contact (ID: ${phoneContact.id}) for user ${existingUserId}`,
              4,
              LogStatus.Success,
              eventType,
            );
            // Fetch Forewarn background check for the new phone contact
            await this.fetchAndUpdateForewarnBackgroundCheck(
              phoneContact.id,
              contactInfo.phone,
            );
          }
        }

        // If threadId was provided but user doesn't have a thread contact, create it
        if (contactInfo.threadId && !hasThread) {
          await this.createContactLog(
            operationId,
            `[CREATE] Creating missing thread contact for existing user ${existingUserId}`,
            4,
            LogStatus.Info,
            eventType,
          );

          this.logger.log(
            `[${operationId}] Creating missing thread contact for existing user ${existingUserId}`,
          );

          const threadContact = await this.insertOrUpdateContact({
            type: 'thread',
            value: contactInfo.threadId,
            hyatus_user_id: existingUserId,
            zendesk_user_ids: zendeskUserIds,
            primary_zendesk_user_id: primaryZendeskUserId,
            name: fullName || referenceContact?.name,
            contact_type: 'manual',
            source_id: `manual-user-${existingUserId}`,
            source_data: {
              hyatus_user_id: existingUserId,
              created_from: 'getOrCreateUserByContact',
              copied_zendesk_info_from_contact_id: referenceContact?.id,
            },
          });
          if (threadContact) {
            createdContacts.push(threadContact);
            await this.createContactLog(
              operationId,
              `[CREATE] Successfully created thread contact (ID: ${threadContact.id}) for user ${existingUserId}`,
              4,
              LogStatus.Success,
              eventType,
            );
          }
        }

        // Before returning, check if any contacts are missing Zendesk user IDs
        // This is a final safety check to ensure all contacts have Zendesk IDs
        await this.createContactLog(
          operationId,
          `[SAFETY_CHECK] Verifying all contacts have Zendesk user IDs`,
          4,
          LogStatus.Info,
          eventType,
        );

        const updatedExistingContacts =
          await this.getContactsByHyatusUserId(existingUserId);
        // Filter out ignored contacts - they should not be updated
        const updatedNonIgnoredContacts = updatedExistingContacts.filter(c => !c.ignore_contact);
        const contactsMissingZendeskId = updatedNonIgnoredContacts.filter(
          (c) => !c.primary_zendesk_user_id,
        );

        if (contactsMissingZendeskId.length > 0) {
          await this.createContactLog(
            operationId,
            `[SAFETY_CHECK] Found ${contactsMissingZendeskId.length} non-ignored contact(s) without Zendesk user ID, will create/update`,
            4,
            LogStatus.Warning,
            eventType,
          );

          this.logger.warn(
            `[${operationId}] Found ${contactsMissingZendeskId.length} non-ignored contact(s) without Zendesk user ID for user ${existingUserId}, creating Zendesk user`,
          );

          // Get email and phone from existing non-ignored contacts to create Zendesk user if not already created
          let finalZendeskUserInfo = zendeskUserInfo;

          if (!finalZendeskUserInfo) {
            const emailForZendesk =
              updatedNonIgnoredContacts.find((c) => c.type === 'email')?.value ||
              contactInfo.email;
            const phoneForZendesk =
              updatedNonIgnoredContacts.find((c) => c.type === 'phone')?.value ||
              contactInfo.phone;

            finalZendeskUserInfo = await this.searchOrCreateZendeskUser(
              emailForZendesk,
              phoneForZendesk,
              fullName || updatedNonIgnoredContacts[0]?.name || 'Unknown Guest',
            );
          }

          if (finalZendeskUserInfo) {
            await this.createContactLog(
              operationId,
              `[UPDATE] Updating ${contactsMissingZendeskId.length} non-ignored contact(s) with Zendesk user ${finalZendeskUserInfo.id}`,
              5,
              LogStatus.Info,
              eventType,
            );

            // Update only non-ignored contacts that are missing Zendesk user ID
            for (const contact of contactsMissingZendeskId) {
              await this.dataSource.query(
                `UPDATE contacts 
                 SET zendesk_user_ids = ?, 
                     primary_zendesk_user_id = ?,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE id = ?`,
                [
                  JSON.stringify([finalZendeskUserInfo.id.toString()]),
                  finalZendeskUserInfo.id.toString(),
                  contact.id,
                ],
              );
            }

            await this.createContactLog(
              operationId,
              `[UPDATE] Successfully updated ${contactsMissingZendeskId.length} non-ignored contact(s) with Zendesk user ${finalZendeskUserInfo.id}`,
              5,
              LogStatus.Success,
              eventType,
            );

            this.logger.log(
              `[${operationId}] Updated ${contactsMissingZendeskId.length} non-ignored contact(s) with Zendesk user ${finalZendeskUserInfo.id}`,
            );

            // Update return values with the Zendesk info
            const finalZendeskUserIds = [finalZendeskUserInfo.id.toString()];
            const finalPrimaryZendeskUserId =
              finalZendeskUserInfo.id.toString();

            if (createdContacts.length > 0) {
              return {
                hyatus_user_id: existingUserId,
                created: false,
                message: `Found existing user: ${existingUserId}, created ${createdContacts.length} missing contact(s), updated ${contactsMissingZendeskId.length} contact(s) with Zendesk user`,
                contacts_created: createdContacts,
                zendesk_user_ids: finalZendeskUserIds,
                primary_zendesk_user_id: finalPrimaryZendeskUserId,
              };
            }

            return {
              hyatus_user_id: existingUserId,
              created: false,
              message: `Found existing user: ${existingUserId}, updated ${contactsMissingZendeskId.length} contact(s) with Zendesk user`,
              zendesk_user_ids: finalZendeskUserIds,
              primary_zendesk_user_id: finalPrimaryZendeskUserId,
            };
          }
        }

        if (createdContacts.length > 0) {
          const duration = Date.now() - startTime;
          await this.createContactLog(
            operationId,
            `[SUCCESS] Found existing user ${existingUserId}, created ${createdContacts.length} missing contact(s). Duration: ${duration}ms`,
            1,
            LogStatus.Success,
            eventType,
          );

          this.logger.log(
            `[${operationId}] Created ${createdContacts.length} missing contact(s) for existing user ${existingUserId}`,
          );
          return {
            hyatus_user_id: existingUserId,
            created: false,
            message: `Found existing user: ${existingUserId}, created ${createdContacts.length} missing contact(s)`,
            contacts_created: createdContacts,
            zendesk_user_ids: zendeskUserIds,
            primary_zendesk_user_id: primaryZendeskUserId,
          };
        }

        const duration = Date.now() - startTime;
        await this.createContactLog(
          operationId,
          `[SUCCESS] Found existing user ${existingUserId}. Duration: ${duration}ms`,
          1,
          LogStatus.Success,
          eventType,
        );

        return {
          hyatus_user_id: existingUserId,
          created: false,
          message: `Found existing user: ${existingUserId}`,
          zendesk_user_ids: zendeskUserIds,
          primary_zendesk_user_id: primaryZendeskUserId,
        };
      }

      // No existing user found, create a new one
      await this.createContactLog(
        operationId,
        `[NOT_FOUND] No existing user found, creating new user`,
        2,
        LogStatus.Info,
        eventType,
      );

      this.logger.log(
        `[${operationId}] No existing user found, creating new user for contact`,
      );

      const newUserId = await this.createHyatusUser();

      await this.createContactLog(
        operationId,
        `[CREATE] Created new Hyatus user: ${newUserId}`,
        3,
        LogStatus.Success,
        eventType,
      );

      // Search or create Zendesk user for the new contacts
      await this.createContactLog(
        operationId,
        `[ZENDESK] Searching/creating Zendesk user for new Hyatus user ${newUserId}`,
        3,
        LogStatus.Info,
        eventType,
      );

      const zendeskUserInfo = await this.searchOrCreateZendeskUser(
        contactInfo.email,
        contactInfo.phone,
        fullName || 'Unknown', // Use provided name or default to 'Unknown'
      );

      if (zendeskUserInfo) {
        await this.createContactLog(
          operationId,
          `[ZENDESK] Successfully obtained Zendesk user ${zendeskUserInfo.id} for new user ${newUserId}`,
          3,
          LogStatus.Success,
          eventType,
        );
      } else {
        await this.createContactLog(
          operationId,
          `[ZENDESK] No Zendesk user created for new user ${newUserId}`,
          3,
          LogStatus.Warning,
          eventType,
        );
      }

      const zendeskUserIds = zendeskUserInfo
        ? [zendeskUserInfo.id.toString()]
        : [];
      const primaryZendeskUserId = zendeskUserInfo
        ? zendeskUserInfo.id.toString()
        : null;

      // Create contacts for email and phone and thread
      const createdContacts: ContactRecord[] = [];

      await this.createContactLog(
        operationId,
        `[CREATE] Creating contacts for new user ${newUserId}`,
        4,
        LogStatus.Info,
        eventType,
      );

      if (contactInfo.email) {
        const emailContact = await this.insertOrUpdateContact({
          type: 'email',
          value: contactInfo.email,
          hyatus_user_id: newUserId,
          zendesk_user_ids: zendeskUserIds,
          primary_zendesk_user_id: primaryZendeskUserId,
          name: fullName,
          contact_type: 'manual',
          source_id: `manual-user-${newUserId}`,
          source_data: {
            hyatus_user_id: newUserId,
            created_from: 'getOrCreateUserByContact',
            zendesk_user_created: !!zendeskUserInfo,
          },
        });
        if (emailContact) {
          createdContacts.push(emailContact);
        }
      }

      if (contactInfo.phone) {
        const phoneContact = await this.insertOrUpdateContact({
          type: 'phone',
          value: contactInfo.phone,
          hyatus_user_id: newUserId,
          zendesk_user_ids: zendeskUserIds,
          primary_zendesk_user_id: primaryZendeskUserId,
          name: fullName,
          contact_type: 'manual',
          source_id: `manual-user-${newUserId}`,
          source_data: {
            hyatus_user_id: newUserId,
            created_from: 'getOrCreateUserByContact',
            zendesk_user_created: !!zendeskUserInfo,
          },
        });
        if (phoneContact) {
          createdContacts.push(phoneContact);
          // Fetch Forewarn background check for the new phone contact
          await this.fetchAndUpdateForewarnBackgroundCheck(
            phoneContact.id,
            contactInfo.phone,
          );
        }
      }

      if (contactInfo.threadId) {
        const threadContact = await this.insertOrUpdateContact({
          type: 'thread',
          value: contactInfo.threadId,
          hyatus_user_id: newUserId,
          zendesk_user_ids: zendeskUserIds,
          primary_zendesk_user_id: primaryZendeskUserId,
          name: fullName,
          contact_type: 'manual',
          source_id: `manual-user-${newUserId}`,
          source_data: {
            hyatus_user_id: newUserId,
            created_from: 'getOrCreateUserByContact',
            zendesk_user_created: !!zendeskUserInfo,
          },
        });
        if (threadContact) {
          createdContacts.push(threadContact);
        }
      }

      const duration = Date.now() - startTime;
      await this.createContactLog(
        operationId,
        `[SUCCESS] Created new user ${newUserId} with ${createdContacts.length} contact(s)${zendeskUserInfo ? ` and Zendesk user ${zendeskUserInfo.id}` : ''}. Duration: ${duration}ms`,
        1,
        LogStatus.Success,
        eventType,
      );

      this.logger.log(
        `[${operationId}] Created new user ${newUserId} with ${createdContacts.length} contacts${zendeskUserInfo ? ` and Zendesk user ${zendeskUserInfo.id}` : ''}`,
      );

      return {
        hyatus_user_id: newUserId,
        created: true,
        message: `Created new user: ${newUserId}${zendeskUserInfo ? ` with Zendesk user ${zendeskUserInfo.id}` : ''}`,
        contacts_created: createdContacts,
        zendesk_user_ids: zendeskUserIds,
        primary_zendesk_user_id: primaryZendeskUserId,
      };
    } catch (error) {
      const duration = Date.now() - startTime;
      await this.createContactLog(
        operationId,
        `[ERROR] Failed to get or create user by contact: ${error.message}. Duration: ${duration}ms`,
        1,
        LogStatus.Error,
        eventType,
        {
          email: contactInfo.email || 'N/A',
          error_message: error.message,
          error_stack: error.stack,
        },
      );

      this.logger.error(
        `[${operationId}] Error getting or creating user by contact - email: ${contactInfo.email}, phone: ${contactInfo.phone}, threadId: ${contactInfo.threadId}:`,
        error,
      );
      throw error;
    }
  }

  async getContactsByUserId(userId: number): Promise<ContactRecord[]> {
    const query = `SELECT * FROM contacts WHERE hyatus_user_id = ?`;
    const contacts = await this.dataSource.query(query, [userId]);
    return contacts.map((contact) => this.parseContactRecord(contact));
  }

  async getForewarnBackgroundByReservationId(
    reservationId: string,
  ): Promise<any> {
    const contacts = await this.getContactsByReservationId(reservationId);
    const backgroundChecks: any[] = [];
    for (const contact of contacts) {
      if (contact.type === 'phone') {
        const backgroundCheck = await this.getForewarnBackgroundCheck(
          contact.value,
        );
        if (backgroundCheck) {
          backgroundChecks.push(backgroundCheck);
        }
      }
    }
    return backgroundChecks;
  }

  async getForewarnBackgroundByUserId(userId: number): Promise<any> {
    const query = `
      SELECT pb.*
      FROM people_background pb
      WHERE pb.number IN (
        SELECT ctx.value
        FROM contacts ctx
        WHERE ctx.type = 'phone'
          AND ctx.hyatus_user_id = ?
      )
    `;

    const backgroundChecks = await this.dataSource.query(query, [userId]);

    return backgroundChecks;
  }

  async getContactsByReservationId(
    reservationId: string,
  ): Promise<ContactRecord[]> {
    const query = `SELECT * FROM contacts WHERE source_id = ?`;
    const contacts = await this.dataSource.query(query, [reservationId]);
    return contacts.map((contact) => this.parseContactRecord(contact));
  }
}
