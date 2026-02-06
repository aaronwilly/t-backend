import {
  BadRequestException,
  Injectable,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { ZendeskApiService } from 'src/zendesk-api/zendesk-api.service';
import { ZendeskUserService } from 'src/zendesk-user/zendesk-user.service';
import {
  ZendeskComment,
  ZendeskCommentDocument,
} from './schemas/zendesk-comments.schema';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  status_map,
  ZendeskTicket,
  ZendeskTicketDocument,
} from './schemas/zendesk-tickets.schema';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { getNearestRes } from './lib/getNearestRes';
import { isValidEmail, isValidPhone } from '../utils/contact-validation';
import {
  AiPromptType,
  CustomPromptFieldType,
  FindCommentsQueryDto,
  FindCommentsSummaryQueryDto,
  ReturnFields,
  TextFormatAI,
} from './dto/find-comments.dto';
import {
  ConversationHistoryQueryDto,
  ConversationHistoryResponseDto,
  SearchMode,
  SortOrder,
} from './dto/conversation-history.dto';
import { FaissStore } from '@langchain/community/vectorstores/faiss';
import { OpenAIEmbeddings } from '@langchain/openai';
import { ZendeskCommentsAiSummaryService } from './zendesk-comments-ai-summary.service';
import { ZendeskCommentsNextResponseService } from './zendesk-comments-next-response.service';
import { keys } from 'src/configs/keys';
import {
  ZendeskUser,
  ZendeskUserDocument,
} from 'src/zendesk-user/schemas/zendesk-users.schema';
import { ZendeskContactsService } from 'src/zendesk-contacts/zendesk-contacts.service';
import { AiClassificationQueueService } from 'src/queues/services/ai-classification-queue.service';

@Injectable()
export class ZendeskCommentsUpdateService {
  private embeddings: OpenAIEmbeddings;

  constructor(
    private zendeskApiService: ZendeskApiService,
    private zendeskCommentsAiSummaryService: ZendeskCommentsAiSummaryService,
    private zendeskCommentsNextResponseService: ZendeskCommentsNextResponseService,
    @InjectDataSource() private dataSource: DataSource,
    private zendeskUserService: ZendeskUserService,
    private httpService: HttpService,
    @InjectModel(ZendeskComment.name, 'zendesk')
    private zendeskCommentModel: Model<ZendeskCommentDocument>,
    @InjectModel(ZendeskTicket.name, 'zendesk')
    private zendeskTicketModel: Model<ZendeskTicketDocument>,
    @InjectModel(ZendeskUser.name, 'zendesk')
    private zendeskUserModel: Model<ZendeskUserDocument>,
    @Inject(forwardRef(() => ZendeskContactsService))
    private zendeskContactsService: ZendeskContactsService,
    @Inject(forwardRef(() => AiClassificationQueueService))
    private aiClassificationQueueService: AiClassificationQueueService,
  ) {
    this.embeddings = new OpenAIEmbeddings({
      model: 'text-embedding-3-small',
      apiKey: keys.openAI.apiKey,
    });
  }

  async findAll() {
    return `OK`;
  }

  // Update zendesk comments
  async findComments(findCommentsQueryDto?: FindCommentsQueryDto) {
    const tickets = [];
    if (!findCommentsQueryDto.user_id && !findCommentsQueryDto.reservation_id) {
      throw new BadRequestException('User_id or reservation_id is required');
    }
    if (findCommentsQueryDto.user_id) {
      tickets.push(
        ...(await this.zendeskTicketModel.find({
          hyatus_user_id: findCommentsQueryDto.user_id,
        })),
      );
    }
    if (findCommentsQueryDto.reservation_id) {
      tickets.push(
        ...(await this.zendeskTicketModel.find({
          reservation_id: findCommentsQueryDto.reservation_id,
        })),
      );
    }

    const allCommentsSorted = await this.zendeskCommentModel
      .find({
        ticket_id: { $in: tickets.map((e) => e.id) },
      })
      .sort({ created_at: -1 });

    return allCommentsSorted;
  }
  // Update zendesk comments
  async updateComments(
    id: number,
    forceAiClassification = false,
  ): ReturnType<ZendeskApiService['fetchZendeskComments']> {
    // Fetch all comments for a ticket - Returns users and commments
    const response = await this.zendeskApiService.fetchZendeskComments(id);

    // Fetch the ticket
    const ticketResponse = await this.zendeskApiService.fetchZendeskTickets(id);

    // Fetch conversation log for the ticket
    let conversationLogResponse = null;
    try {
      conversationLogResponse =
        await this.zendeskApiService.fetchConversationLog(id);
    } catch (error) {
      console.warn(
        `Failed to fetch conversation log for ticket ${id}:`,
        error.message,
      );
      // Continue without conversation log if it fails
    }

    if (!response) {
      throw new BadRequestException('Ticket not found');
    }

    // 1: First add/update the users
    const users = response.users;
    const savedUserData = [];
    for (const user of users) {
      savedUserData.push(await this.zendeskUserService.addOrUpdateUser(user));
    }

    // --- Update ticket ---
    // 1. Check if the ticket already exists
    let ticket = await this.zendeskTicketModel.findOne({ id });

    let findUser = null;

    // 2. Verify if the user associated with the ticket exists
    findUser = savedUserData.find(
      (user) => user?.id === ticketResponse.ticket.requester_id,
    );

    if (!findUser) {
      // If user not found in the savedUserData, fetch the user from the external service
      const response = await this.zendeskUserService.fetchAndUpdateUser(
        ticketResponse.ticket.requester_id,
      );
      findUser = response;
    }

    if (!findUser) {
      throw new BadRequestException('User not found');
    }

    // If no ticket record, create a new one (using upsert to avoid duplicate key errors)
    if (!ticket) {
      ticket = await this.zendeskTicketModel.findOneAndUpdate(
        { id: ticketResponse.ticket.id },
        {
          $setOnInsert: {
            id: ticketResponse.ticket.id,
            requester_id: findUser,
            requester_phone: findUser.phone,
            requester_email: findUser.email,
            requester_secondary_email: findUser.requester_secondary_email,
            reservation_id: null,
            hyatus_user_id: null,
            requester_name: findUser.name,
            status: status_map?.[ticketResponse.ticket.status],
          },
        },
        { upsert: true, new: true },
      );
    }

    // ---- Update comments ----
    // 2: Then get all comments with that tickets
    const comments = response.comments;

    // Process conversation log events
    const conversationEvents = conversationLogResponse?.events || [];

    // Get all existing records for this ticket from database
    const existingComments = await this.zendeskCommentModel.find({
      ticket_id: Number(id),
    });

    // Create a map of existing comments by their original ID (both string and number formats)
    const existingCommentMap = new Map();
    existingComments.forEach((comment) => {
      // Store both string and number versions of the ID
      existingCommentMap.set(comment.id.toString(), comment);
      existingCommentMap.set(comment.id, comment);
      // Also store by audit_id if it exists (for traditional comments)
      if (comment.audit_id) {
        existingCommentMap.set(comment.audit_id.toString(), comment);
      }
    });

    // Filter new comments - prioritize traditional comments
    const newComments = comments.filter((comment) => {
      const commentIdStr = comment.id.toString();
      const commentIdNum = comment.id;

      // Check if this comment already exists (by ID or audit_id)
      return (
        !existingCommentMap.has(commentIdStr) &&
        !existingCommentMap.has(commentIdNum) &&
        !existingCommentMap.has(comment.audit_id?.toString())
      );
    });

    // Filter conversation events - only add if not already covered by traditional comments
    const newConversationEvents = conversationEvents.filter((event) => {
      // Skip if this exact conversation event already exists
      if (existingCommentMap.has(event.id)) {
        return false;
      }

      // Skip if this is a "Comment" type event and we already have it as a traditional comment
      if (event.type === 'Comment') {
        // Check if we have a traditional comment with the same audit_id or content
        return false;
      }

      return true;
    });

    // ---- Reservation classification ----

    // Find the latest activity from both comments and conversation events
    const allActivities = [
      ...comments.map((comment) => ({ ...comment, source: 'comment' })),
      ...conversationEvents.map((event) => ({
        ...event,
        source: 'conversation',
        created_at: event.created_at || event.received_at,
      })),
    ];

    const latestComment = allActivities.length
      ? allActivities
          .slice()
          .sort(
            (a, b) =>
              new Date(a.created_at).valueOf() -
              new Date(b.created_at).valueOf(),
          )
          .at(-1)
      : null;

    // Helper to retrieve reservation details via phone or email
    const getReservationByPhoneOrEmail = async () => {
      return this.getNearestResFromEmail({
        phone: findUser?.phone ? findUser?.phone : null,
        email: findUser?.email ? findUser?.email : null,
        created_at: latestComment?.created_at,
        hyatus_user_id: findUser?.user_fields?.hyatus_user_id,
      });
    };

    // System contacts that should not use threadId for reservation lookup
    const systemPhones = ['+12012527480', '+12017013713'];
    const systemEmails = [
      'reservations@hyatus.com',
      'accounts@hyatus.com',
      'no-reply@airbnb.com',
    ];

    // Check if the user's contact is a system contact
    const isSystemContact =
      (findUser?.phone && systemPhones.includes(findUser.phone)) ||
      (findUser?.email && systemEmails.includes(findUser.email.toLowerCase()));

    // Extract threadId from custom fields, if present
    const threadId = ticketResponse.ticket.custom_fields.find(
      (field) => field.id === 27874361159963,
    )?.value as number | null;

    let reservation_id = null;
    let user_id = null;

    // Check if reservation was manually overridden - if so, skip automatic reservation updates
    if (ticket?.manual_reservation_override) {
      reservation_id = ticket.reservation_id
        ? ticket.reservation_id.toString()
        : null;
      user_id = ticket.hyatus_user_id || null;
    } else {
      // Process thread ID through the contacts service if present
      if (threadId) {
        try {
          console.log(
            `Processing thread ID ${threadId} for ticket ${id} with Zendesk user ${findUser.id}`,
          );

          const threadProcessingResult =
            await this.zendeskContactsService.processThreadId(
              threadId,
              findUser.id,
              findUser.name,
            );

          if (threadProcessingResult.reservation_id) {
            reservation_id = threadProcessingResult.reservation_id;
            user_id = threadProcessingResult.hyatus_user_id
              ? Number(threadProcessingResult.hyatus_user_id)
              : null;

            console.log(
              `Thread ID ${threadId} processed successfully. Reservation: ${reservation_id}, Hyatus User: ${user_id}, Contact: ${threadProcessingResult.contact_id}`,
            );
          } else {
            console.log(
              `Thread ID ${threadId} processed but no reservation found. Falling back to original thread API call.`,
            );

            // Fall back to the original thread API call if processThreadId didn't return a reservation
            const threadData =
              await this.zendeskApiService.fetchThreads(threadId);
            reservation_id = threadData || null;
            user_id = await this.getReservationInfoById(reservation_id);
          }
        } catch (error) {
          console.error(
            `Failed to process thread ID ${threadId} through contacts service:`,
            error.message,
          );

          // Fall back to the original thread API call on error
          const threadData =
            await this.zendeskApiService.fetchThreads(threadId);
          reservation_id = threadData || null;
          user_id = await this.getReservationInfoById(reservation_id);
        }
      } else if (!isSystemContact) {
        // If no threadId and not a system contact, classify by phone/email
        const resInfo = await getReservationByPhoneOrEmail();
        reservation_id = resInfo.reservation_id;
        user_id = resInfo.user_id;
      }
      console.log(
        reservation_id
          ? 'Reservation ID: ' + reservation_id + ' found for ticket ' + id
          : 'No reservation ID found for ticket ' + id,
      );

      // Add logic to reclassify reservation using ai prediction if reservation_id is not found
      // If forceAiClassification is true, perform classification immediately
      // Otherwise, schedule it in the queue with a 5-minute delay
      if (!reservation_id) {
        if (forceAiClassification) {
          try {
            console.log(
              `Attempting conversation identification for unclassified ticket ${id}`,
            );

            // Call the conversation identification API to get reservation data
            const identificationResponse =
              await this.identifyConversationReservation(id);

            // Process the response and update the ticket with reservation data
            const identifiedReservationId =
              await this.processConversationIdentificationResponse(
                id,
                identificationResponse,
              );

            // Update the last classification attempt timestamp
            await this.zendeskTicketModel.updateOne(
              { id },
              {
                conversation_identification_updated_at: new Date(),
              },
            );

            // If a single reservation was identified, use it
            if (identifiedReservationId) {
              reservation_id = identifiedReservationId;
              user_id = await this.getReservationInfoById(reservation_id);
              console.log(
                `Successfully classified ticket ${id} to reservation ${reservation_id}`,
              );
            } else {
              console.log(
                `Classification attempted for ticket ${id} but no reservation identified`,
              );
            }
          } catch (error) {
            console.error(
              `Failed to identify conversation reservation for ticket ${id}:`,
              error.message,
            );

            // Still update the timestamp even if classification failed
            // to prevent repeated attempts for tickets that consistently fail
            await this.zendeskTicketModel.updateOne(
              { id },
              {
                conversation_identification_updated_at: new Date(),
              },
            );

            // Continue without reservation_id if identification fails
          }
        } else {
          // New comments detected, schedule AI classification with 5-minute delay
          // This will cancel any existing queue entry for this ticket
          try {
            await this.aiClassificationQueueService.scheduleClassification(id);
            console.log(
              `Scheduled AI classification for ticket ${id} with 5-minute delay (${newComments.length} new comments, ${newConversationEvents.length} new events)`,
            );
          } catch (error) {
            console.error(
              `Failed to schedule AI classification for ticket ${id}:`,
              error.message,
            );
          }
        }
      }
    }

    // Handle Hyatus placeholder user - search for real user after reservation is classified
    // If requester is the Hyatus placeholder user (ID: 1268806764950) or has "Hyatus" in name
    if (
      findUser &&
      reservation_id &&
      (findUser.id === 1268806764950 || findUser.name?.includes('Hyatus'))
    ) {
      try {
        console.log(
          `Detected Hyatus placeholder user (ID: ${findUser.id}, Name: ${findUser.name}) for ticket ${id}. Searching for real user.`,
        );

        // First, get unique non-Hyatus end users from comments
        const nonHyatusEndUserIds = Array.from(
          new Set(
            comments
              .map((comment) => {
                // Find the user who authored this comment
                const author = savedUserData.find(
                  (user) => user?.id === comment.author_id,
                );
                // Filter for end-user role, exclude Hyatus users
                if (
                  author &&
                  author.role === 'end-user' &&
                  !author.name?.includes('Hyatus') &&
                  author.id !== 1268806764950
                ) {
                  return author.id;
                }
                return null;
              })
              .filter((id) => id !== null),
          ),
        );

        console.log(
          `Found ${nonHyatusEndUserIds.length} unique non-Hyatus end user(s) in comments: ${nonHyatusEndUserIds.join(', ')}`,
        );

        let realZendeskUser = null;

        // If there are non-Hyatus end users in comments, use the first one
        if (nonHyatusEndUserIds.length > 0) {
          const endUserId = nonHyatusEndUserIds[0];
          console.log(`Using non-Hyatus end user from comments: ${endUserId}`);

          // Find the user in savedUserData or fetch from Zendesk
          realZendeskUser = savedUserData.find(
            (user) => user?.id === endUserId,
          );

          if (!realZendeskUser) {
            // Fetch the user if not in savedUserData
            realZendeskUser =
              await this.zendeskUserService.fetchAndUpdateUser(endUserId);
          }
        } else {
          // Fall back to finding/creating user from reservation data
          console.log(
            `No non-Hyatus end users found in comments. Searching for real user based on reservation ${reservation_id}`,
          );

          // Get reservation details to find email and phone
          const reservationQuery = `
            SELECT email, phone, name, sur_name 
            FROM reservations 
            WHERE reservation_id = ?
            LIMIT 1
          `;
          const reservationData = await this.dataSource.query(
            reservationQuery,
            [reservation_id],
          );

          if (reservationData && reservationData.length > 0) {
            const reservation = reservationData[0];
            const reservationEmail = reservation.email;
            const reservationPhone = reservation.phone;
            const reservationName =
              reservation.name && reservation.sur_name
                ? `${reservation.name} ${reservation.sur_name}`
                : reservation.name || 'Unknown';

            console.log(
              `Searching for Zendesk user with email: ${reservationEmail}, phone: ${reservationPhone}`,
            );

            // First, try to search by email with retry logic (for recently created users)
            if (reservationEmail && isValidEmail(reservationEmail)) {
              realZendeskUser =
                await this.zendeskApiService.searchZendeskUserWithRetry(
                  reservationEmail,
                  4,
                  2000,
                );
            }

            // If not found by email, try searching by phone
            if (
              !realZendeskUser &&
              reservationPhone &&
              isValidPhone(reservationPhone)
            ) {
              realZendeskUser =
                await this.zendeskApiService.searchZendeskUser(
                  reservationPhone,
                );
            }

            // If no user found, create a new one
            if (!realZendeskUser) {
              console.log(
                `No existing Zendesk user found. Creating new user for reservation ${reservation_id}`,
              );
              realZendeskUser = await this.zendeskApiService.createZendeskUser({
                name: reservationName,
                email: reservationEmail || undefined,
                phone: reservationPhone || undefined,
              });
            }
          }
        }

        if (realZendeskUser) {
          console.log(
            `Found/created real Zendesk user ${realZendeskUser.id} for ticket ${id}. Updating ticket requester from ${findUser.id} to ${realZendeskUser.id}`,
          );

          // Update the ticket in Zendesk to use the real user as requester
          try {
            await this.httpService.axiosRef.put(
              `https://${process.env.ZENDESK_SUBDOMAIN}.zendesk.com/api/v2/tickets/${id}.json`,
              {
                ticket: {
                  requester_id: realZendeskUser.id,
                },
              },
              {
                headers: {
                  Authorization: `Basic ${Buffer.from(
                    `${process.env.ZENDESK_EMAIL}/token:${process.env.ZENDESK_API_TOKEN}`,
                  ).toString('base64')}`,
                  'Content-Type': 'application/json',
                },
              },
            );

            console.log(
              `Successfully updated ticket ${id} requester_id in Zendesk`,
            );
          } catch (updateError) {
            console.error(
              `Failed to update ticket ${id} in Zendesk:`,
              updateError.message,
            );
            // Continue even if update fails - we'll use the new user locally
          }

          // Fetch or update the real user in our database
          const realUserInDb = await this.zendeskUserService.fetchAndUpdateUser(
            realZendeskUser.id,
          );

          // Replace findUser with the real user for subsequent operations
          findUser = realUserInDb || realZendeskUser;

          console.log(
            `Updated findUser to real user: ${findUser.id} (${findUser.name})`,
          );
        }
      } catch (error) {
        console.error(
          `Error replacing Hyatus placeholder user for ticket ${id}:`,
          error.message,
        );
        // Continue with the placeholder user if replacement fails
      }
    }

    // If ticket has more than 1 comment
    // let ticketSummary = null;
    // let summary_generated_datetime = null;
    // Add summary logic here
    // If ticket has more than 1 comment
    // if (comments?.length >= 1) {
    //   const { ticketSummary: ticketSummaryData, summaryGeneratedDatetime } =
    //     await this.generateTicketSummary(ticket);
    //   ticketSummary = ticketSummaryData;
    //   summary_generated_datetime = summaryGeneratedDatetime;
    // }

    console.log(
      reservation_id
        ? 'Reservation ID: ' + reservation_id + ' saving for ticket ' + id
        : 'No reservation ID found for ticket ' + id,
    );

    // If ticket record exists, only update if last updated more than 30 minutes ago
    if (ticket) {
      await this.zendeskTicketModel.updateOne(
        { id },
        {
          requester_id: findUser,
          requester_phone: findUser.phone,
          requester_email: findUser.email,
          requester_secondary_email: findUser.requester_secondary_email,
          reservation_id: reservation_id ? Number(reservation_id) : null,
          hyatus_user_id: user_id ? Number(user_id) : null,
          last_comment_at: latestComment?.created_at,
          requester_name: findUser.name,
          // summary: ticketSummary,
          // summary_generated_datetime: summary_generated_datetime,
          status: status_map?.[ticketResponse.ticket.status],
        },
      );
    }

    // Extract threadId from custom fields, if present
    const verifyOldReservation = ticketResponse.ticket.custom_fields.find(
      (field) => field.id === 23639989695131,
    )?.value as number;

    if (verifyOldReservation) {
      const resInfo =
        await this.zendeskApiService.getCustomObjectByObjectRef(
          verifyOldReservation,
        );
      if (resInfo) {
        await this.zendeskTicketModel.updateOne(
          { id },
          {
            old_classification_reservation_id:
              resInfo?.custom_object_fields?.reservation_id,
          },
        );
      }
    }

    // ---- Reservation classification ends ----

    // Clean up any existing duplicates before inserting new ones
    await this.cleanupDuplicateComments(id);

    // - Insert all comments that are new
    if (newComments.length > 0) {
      const bulkOps = newComments.map((comment) => ({
        updateOne: {
          filter: { id: comment.id.toString() },
          update: {
            $setOnInsert: {
              ...comment,
              id: comment.id.toString(), // Ensure ID is string
              author_id:
                comment.author_id == -1
                  ? null
                  : [...savedUserData, findUser].find(
                      (user) => user?.id === comment.author_id,
                    ),
              ticket_id: Number(id),
            },
          },
          upsert: true,
        },
      }));

      try {
        await this.zendeskCommentModel.bulkWrite(bulkOps, { ordered: false });
      } catch (error) {
        // Handle errors other than duplicates
        if (error.code !== 11000) {
          throw error;
        }
        // Duplicate key errors can be ignored since they're already handled by upsert
      }
    }

    // - Insert all conversation events that are new
    if (newConversationEvents.length > 0) {
      const conversationBulkOps = newConversationEvents.map((event) => {
        // Transform conversation event to match comment schema
        const transformedEvent = this.transformConversationEventToComment(
          event,
          id,
          savedUserData,
          findUser,
        );

        return {
          updateOne: {
            filter: { id: event.id },
            update: {
              $setOnInsert: transformedEvent,
            },
            upsert: true,
          },
        };
      });

      try {
        await this.zendeskCommentModel.bulkWrite(conversationBulkOps, {
          ordered: false,
        });
      } catch (error) {
        // Handle errors other than duplicates
        if (error.code !== 11000) {
          throw error;
        }
        // Duplicate key errors can be ignored since they're already handled by upsert
      }
    }

    // ---- Ticket Update: Update ticket subject name ----
    if (ticketResponse.ticket.subject) {
      const shouldUpdateSubject = this.isAutoGeneratedSubject(
        ticketResponse.ticket.subject,
      );

      if (shouldUpdateSubject) {
        try {
          console.log(
            `Ticket ${id} has auto-generated subject: "${ticketResponse.ticket.subject}". Generating new subject...`,
          );

          const newSubject =
            await this.zendeskCommentsAiSummaryService.generateTicketSubject(
              id,
            );

          if (newSubject) {
            // Update the ticket subject via Zendesk API
            await this.zendeskApiService.updateZendeskTicket(id, {
              subject: newSubject,
            });

            console.log(
              `Successfully updated ticket ${id} subject to: "${newSubject}"`,
            );
          }
        } catch (error) {
          console.error(
            `Failed to update subject for ticket ${id}:`,
            error.message,
          );
          // Don't throw - this is a non-critical enhancement
        }
      }
    }

    // ---- Ticket Update: Update requester name if generic ----
    if (reservation_id && findUser) {
      const shouldUpdateName = this.isGenericZendeskUserName(findUser.name);

      if (shouldUpdateName) {
        try {
          console.log(
            `Ticket ${id} requester has generic name: "${findUser.name}". Attempting to update from reservation ${reservation_id}...`,
          );

          // Query reservation to get guest name
          const reservationQuery = `
            SELECT name, sur_name
            FROM reservations
            WHERE reservation_id = ?
            LIMIT 1
          `;
          const reservationData = await this.dataSource.query(
            reservationQuery,
            [reservation_id],
          );

          if (
            reservationData &&
            reservationData.length > 0 &&
            (reservationData[0].name || reservationData[0].sur_name)
          ) {
            const reservation = reservationData[0];
            const fullName =
              reservation.name && reservation.sur_name
                ? `${reservation.name} ${reservation.sur_name}`
                : reservation.name || reservation.sur_name;

            if (fullName && fullName.trim().length > 0) {
              // Update in Zendesk
              await this.zendeskApiService.updateZendeskUser(findUser.id, {
                name: fullName.trim(),
              });

              // Update in our local Mongo user record
              await this.zendeskUserModel.updateOne(
                { id: findUser.id },
                { $set: { name: fullName.trim() } },
              );

              // Update the ticket's requester_name field
              await this.zendeskTicketModel.updateOne(
                { id },
                { $set: { requester_name: fullName.trim() } },
              );

              // Keep in-memory value in sync
              findUser.name = fullName.trim();

              console.log(
                `Successfully updated Zendesk user ${findUser.id} name to: "${fullName.trim()}" and updated ticket ${id} requester_name`,
              );
            }
          } else {
            console.log(
              `No valid name found in reservation ${reservation_id} for user ${findUser.id}`,
            );
          }
        } catch (error) {
          console.error(
            `Failed to update generic Zendesk user name for user ${findUser.id} on ticket ${id}:`,
            error.message,
          );
          // Don't throw - this is a non-critical enhancement
        }
      }
    }

    // ---- Next Response Generation ----
    // Generate next response for new end-user comments (including conversation events)
    const allNewMessages = [...newComments, ...newConversationEvents];
    if (allNewMessages.length > 0) {
      await this.generateNextResponseForEndUserComments(
        newComments, // Keep original logic for now, can be enhanced later
        savedUserData,
        findUser,
        id,
        reservation_id,
      );
    }

    return response;
  }

  /**
   * Transform conversation event from Zendesk Conversation Log API to match comment schema
   */
  private transformConversationEventToComment(
    event: any,
    ticketId: number,
    savedUserData: any[],
    findUser: any,
  ): any {
    // Find the author based on zen:support:user_id if available
    let authorId = null;
    if (event.author?.['zen:support:user_id']) {
      const supportUserId = event.author['zen:support:user_id'];
      if (supportUserId !== -1) {
        authorId = [...savedUserData, findUser].find(
          (user) => user?.id === supportUserId,
        );
      }
    }

    // Extract text content from different possible locations
    let textContent = '';
    let htmlContent = '';

    if (event.content?.text) {
      textContent = event.content.text;
    } else if (event.content?.body) {
      if (event.content.type === 'html') {
        htmlContent = event.content.body;
        // Strip HTML tags for plain text version
        textContent = event.content.body.replace(/<[^>]*>/g, '').trim();
      } else {
        textContent = event.content.body;
      }
    }

    return {
      id: event.id,
      ticket_id: Number(ticketId),
      type: event.type,
      author_id: authorId,

      // Content fields - populate both traditional and conversation-specific
      body: htmlContent || textContent,
      html_body: htmlContent,
      plain_body: textContent,
      content: event.content,

      // Metadata and other fields
      public:
        event.metadata?.public !== undefined ? event.metadata.public : true,
      attachments: event.attachments || [],
      created_at: new Date(event.created_at),
      received_at: event.received_at ? new Date(event.received_at) : undefined,
      reference: event.reference,
      metadata: event.metadata,
      author: event.author,
      source: event.source,

      // Traditional comment fields that may not exist in conversation events
      audit_id: undefined, // Conversation events don't have audit_id
      via: undefined, // Conversation events don't have via field in the same format
    };
  }

  /**
   * Generate next response for new end-user comments
   */
  private async generateNextResponseForEndUserComments(
    newComments: any[],
    savedUserData: any[],
    findUser: any,
    ticketId: number,
    reservationId: number | null,
  ): Promise<void> {
    try {
      // Find the latest end-user comment from the new comments
      let latestEndUserComment = null;

      for (const comment of newComments) {
        // Find the author of this comment
        const author =
          comment.author_id == -1
            ? null
            : [...savedUserData, findUser].find(
                (user) => user?.id === comment.author_id,
              );

        // Check if this is an end-user comment (not from an agent)
        if (author && author.role === 'end-user') {
          if (
            !latestEndUserComment ||
            new Date(comment.created_at) >
              new Date(latestEndUserComment.created_at)
          ) {
            latestEndUserComment = comment;
          }
        }
      }

      // If we found a new end-user comment, generate next response
      if (latestEndUserComment) {
        // Check if we've already generated a response for this comment
        const existingTicket = await this.zendeskTicketModel.findOne({
          id: ticketId,
        });

        if (
          !existingTicket ||
          existingTicket.last_enduser_comment_id !== latestEndUserComment.id
        ) {
          console.log(
            `Generating next response for ticket ${ticketId}, comment ${latestEndUserComment.id}`,
          );

          // Generate the next response
          const nextResponse =
            await this.zendeskCommentsNextResponseService.generateNextResponse({
              ticketId: ticketId,
              reservationId: reservationId,
              searchFacts: true,
            });

          // Update the ticket with the next response
          await this.zendeskTicketModel.updateOne(
            { id: ticketId },
            {
              next_response: nextResponse,
              next_response_generated_at: new Date(),
              last_enduser_comment_id: latestEndUserComment.id,
            },
          );

          console.log(
            `Successfully generated and stored next response for ticket ${ticketId}`,
          );
        }
      }
    } catch (error) {
      console.error(
        `Failed to generate next response for ticket ${ticketId}:`,
        error.message,
      );
      // Don't throw the error to avoid breaking the main comment update flow
    }
  }

  /**
   * Fetch next response for a ticket, generate if not found or if forced
   */
  async getNextResponse(
    ticketId: number,
    options: {
      reservationId?: string | number | null;
      internalName?: string | null;
      searchFacts?: boolean;
      forceRegenerate?: boolean;
    } = {},
  ): Promise<{
    success: boolean;
    next_response?: string;
    generated_at?: Date;
    was_cached: boolean;
    message?: string;
  }> {
    try {
      const {
        reservationId,
        internalName,
        searchFacts = false,
        forceRegenerate = false,
      } = options;

      // Find the existing ticket
      const ticket = await this.zendeskTicketModel.findOne({ id: ticketId });

      if (!ticket) {
        return {
          success: false,
          was_cached: false,
          message: 'Ticket not found',
        };
      }

      // If not forcing regeneration and we have a cached response, return it
      if (!forceRegenerate && ticket.next_response) {
        return {
          success: true,
          next_response: ticket.next_response,
          generated_at: ticket.next_response_generated_at,
          was_cached: true,
        };
      }

      // Generate new response
      const nextResponse =
        await this.zendeskCommentsNextResponseService.generateNextResponse({
          ticketId: ticketId,
          reservationId: reservationId || ticket.reservation_id,
          internalName: internalName,
          searchFacts: searchFacts,
        });

      // Update the ticket with the new response
      const now = new Date();
      await this.zendeskTicketModel.updateOne(
        { id: ticketId },
        {
          next_response: nextResponse,
          next_response_generated_at: now,
        },
      );

      return {
        success: true,
        next_response: nextResponse,
        generated_at: now,
        was_cached: false,
      };
    } catch (error) {
      console.error(
        `Failed to get/generate next response for ticket ${ticketId}:`,
        error.message,
      );
      return {
        success: false,
        was_cached: false,
        message: `Failed to generate response: ${error.message}`,
      };
    }
  }
  async getAISummary(targetField?: Partial<FindCommentsSummaryQueryDto>) {
    const summary = await this.zendeskCommentsAiSummaryService.aiSummary({
      customPromptFieldType: CustomPromptFieldType.Static,
      returnDataOnly: false,
      truncateData: true,
      aiPromptType: AiPromptType.Summary,
      textformat: TextFormatAI.JSON,
      secret: keys.zendeskCommentSecret,
      max_comment_token: 60000,
      returnFields: [ReturnFields.commentsInfo],
      ...targetField,
    });
    return summary;
  }

  async reclassifyNewReservation(email?: string, phone?: string) {
    const searchQuery = {
      $and: [
        {
          $or: [
            ...(email ? [{ requester_email: { $eq: email } }] : []),
            ...(phone ? [{ requester_phone: { $eq: phone } }] : []),
          ],
        },
        { reservation_id: null },
      ],
    };

    const tickets = await this.zendeskTicketModel.find(searchQuery);
    if (tickets.length < 1) {
      return 'No tickets found for reclassification';
    }

    for (const ticket of tickets) {
      const comments = await this.zendeskCommentModel.find(
        {
          ticket_id: ticket.id,
        },
        {
          created_at: 1,
        },
      );
      const latestComment = comments[comments.length - 1];

      const resInfo = await this.getNearestResFromEmail({
        ...(email ? { email } : {}),
        ...(phone ? { phone } : {}),
        created_at: latestComment.created_at,
      });

      if (!ticket) {
        throw new BadRequestException('Ticket not found');
      }

      await this.zendeskTicketModel.updateOne(
        { id: ticket.id },
        {
          hyatus_user_id: resInfo?.user_id ?? null,
          reservation_id: resInfo?.reservation_id ?? null,
        },
      );

      // Map ticket contacts to reservation with secondary_mapping=true if reservation was found
      if (resInfo?.reservation_id) {
        try {
          const mappingResult = await this.mapTicketContactsToReservation(
            ticket.id,
            resInfo.reservation_id.toString(),
          );
          console.log(`Reclassification - ${mappingResult.message}`);
        } catch (mappingError) {
          console.error(
            `Failed to map ticket contacts for reclassified ticket ${ticket.id}:`,
            mappingError,
          );
          // Don't fail the reclassification if contact mapping fails
        }
      }
    }
    return tickets;
  }

  /**
   * Map ticket contacts to a reservation with secondary_mapping = true
   * This is used when a ticket is classified (AI or manually) to link the ticket's contacts
   * to the reservation, marking them as secondary mappings to distinguish from original reservation contacts
   */
  async mapTicketContactsToReservation(
    ticketId: number,
    reservationId: string,
  ): Promise<{
    mapped_contacts: number;
    message: string;
  }> {
    try {
      console.log(
        `Mapping contacts from ticket ${ticketId} to reservation ${reservationId} with secondary_mapping=true`,
      );

      // Get the ticket to retrieve email/phone
      const ticket = await this.zendeskTicketModel.findOne({ id: ticketId });

      if (!ticket) {
        console.log(`Ticket ${ticketId} not found`);
        return {
          mapped_contacts: 0,
          message: `Ticket ${ticketId} not found`,
        };
      }

      let mappedCount = 0;

      // Find contacts matching the ticket's email or phone
      const contactSearchConditions = [];
      const contactSearchParams = [];

      if (ticket.requester_email && isValidEmail(ticket.requester_email)) {
        contactSearchConditions.push(`(type = 'email' AND value = ?)`);
        contactSearchParams.push(ticket.requester_email);
      }

      if (ticket.requester_phone && isValidPhone(ticket.requester_phone)) {
        contactSearchConditions.push(`(type = 'phone' AND value = ?)`);
        contactSearchParams.push(ticket.requester_phone);
      }

      if (contactSearchConditions.length === 0) {
        console.log(`No valid email or phone found for ticket ${ticketId}`);
        return {
          mapped_contacts: 0,
          message: `No valid email or phone found for ticket ${ticketId}`,
        };
      }

      // Find all contacts matching the ticket's email or phone
      const contactsQuery = `
        SELECT * FROM contacts 
        WHERE ${contactSearchConditions.join(' OR ')}
      `;

      const contacts = await this.dataSource.query(
        contactsQuery,
        contactSearchParams,
      );

      if (contacts.length === 0) {
        console.log(
          `No contacts found for ticket ${ticketId} with email: ${ticket.requester_email}, phone: ${ticket.requester_phone}`,
        );
        return {
          mapped_contacts: 0,
          message: `No contacts found for ticket ${ticketId}`,
        };
      }

      // Fetch reservation details to compare contact values
      const reservationQuery = `
        SELECT email, phone, guest_email, guest_phone 
        FROM reservations 
        WHERE reservation_id = ?
        LIMIT 1
      `;

      const reservationData = await this.dataSource.query(reservationQuery, [
        reservationId,
      ]);

      if (!reservationData || reservationData.length === 0) {
        console.log(`Reservation ${reservationId} not found in database`);
        return {
          mapped_contacts: 0,
          message: `Reservation ${reservationId} not found`,
        };
      }

      const reservation = reservationData[0];
      const reservationEmails = [
        reservation.email?.toLowerCase()?.trim(),
        reservation.guest_email?.toLowerCase()?.trim(),
      ].filter(Boolean);

      const reservationPhones = [
        reservation.phone?.trim(),
        reservation.guest_phone?.trim(),
      ].filter(Boolean);

      console.log(
        `Reservation ${reservationId} emails: ${reservationEmails.join(', ')}, phones: ${reservationPhones.join(', ')}`,
      );

      // Link each contact to the reservation, checking if it matches reservation data
      for (const contact of contacts) {
        // Determine if this contact matches the reservation's primary data
        let isSecondaryMapping = true;

        if (contact.type === 'email') {
          const contactEmail = contact.value?.toLowerCase()?.trim();
          if (
            contactEmail &&
            reservationEmails.some((resEmail) => resEmail === contactEmail)
          ) {
            isSecondaryMapping = false;
            console.log(
              `Contact ${contact.id} (email: ${contact.value}) MATCHES reservation ${reservationId} - setting secondary_mapping=false`,
            );
          } else {
            console.log(
              `Contact ${contact.id} (email: ${contact.value}) does NOT match reservation ${reservationId} - setting secondary_mapping=true`,
            );
          }
        } else if (contact.type === 'phone') {
          const contactPhone = contact.value?.trim();
          if (
            contactPhone &&
            reservationPhones.some((resPhone) => resPhone === contactPhone)
          ) {
            isSecondaryMapping = false;
            console.log(
              `Contact ${contact.id} (phone: ${contact.value}) MATCHES reservation ${reservationId} - setting secondary_mapping=false`,
            );
          } else {
            console.log(
              `Contact ${contact.id} (phone: ${contact.value}) does NOT match reservation ${reservationId} - setting secondary_mapping=true`,
            );
          }
        } else if (contact.type === 'thread') {
          // For thread type, keep as secondary mapping
          console.log(
            `Contact ${contact.id} (thread: ${contact.value}) - setting secondary_mapping=true (thread contacts are always secondary)`,
          );
        }

        // Check if this contact is already linked to this reservation
        const existingLinkQuery = `
          SELECT * FROM reservation_contacts 
          WHERE reservation_id = ? AND contact_id = ?
          LIMIT 1
        `;

        const existingLinks = await this.dataSource.query(existingLinkQuery, [
          reservationId,
          contact.id,
        ]);

        if (existingLinks.length > 0) {
          // Update existing link with the correct secondary_mapping value
          const existingLink = existingLinks[0];
          if (existingLink.secondary_mapping !== (isSecondaryMapping ? 1 : 0)) {
            const updateQuery = `
              UPDATE reservation_contacts 
              SET secondary_mapping = ?
              WHERE reservation_id = ? AND contact_id = ?
            `;

            await this.dataSource.query(updateQuery, [
              isSecondaryMapping ? 1 : 0,
              reservationId,
              contact.id,
            ]);

            console.log(
              `Updated existing link for contact ${contact.id} to reservation ${reservationId} with secondary_mapping=${isSecondaryMapping}`,
            );
            mappedCount++;
          } else {
            console.log(
              `Contact ${contact.id} already mapped to reservation ${reservationId} with correct secondary_mapping=${isSecondaryMapping}`,
            );
          }
        } else {
          // Create new link with appropriate secondary_mapping value
          await this.zendeskContactsService.linkContactToReservation(
            reservationId,
            contact.id,
            'zendesk_ticket',
            contact.type === 'phone', // is_primary_phone
            contact.type === 'email', // is_primary_email
            isSecondaryMapping, // secondary_mapping based on match
          );

          console.log(
            `Linked contact ${contact.id} to reservation ${reservationId} with secondary_mapping=${isSecondaryMapping}`,
          );
          mappedCount++;
        }
      }

      return {
        mapped_contacts: mappedCount,
        message: `Successfully mapped ${mappedCount} contact(s) from ticket ${ticketId} to reservation ${reservationId}`,
      };
    } catch (error) {
      console.error(
        `Error mapping ticket contacts to reservation - ticket: ${ticketId}, reservation: ${reservationId}:`,
        error,
      );
      throw error;
    }
  }

  async getSingleComment(id: number) {
    const data = await this.zendeskCommentModel
      .findOne({ id })
      .populate('author_id')
      .exec();
    return data;
  }

  async getNearestResFromEmail({
    email,
    phone,
    hyatus_user_id,
    created_at,
  }: {
    email?: string;
    phone?: string;
    hyatus_user_id?: any;
    created_at?: Date;
  }) {
    const userId = hyatus_user_id;
    let nearestRes = null;
    const reservations = [];
    // If a userId is provided, fetch reservations based on that userId
    if (userId) {
      const responseUserId = await this.dataSource.query(
        'SELECT * FROM reservations WHERE user_id = ?',
        [userId],
      );
      reservations.push(...responseUserId);
    }
    // If an email is provided, check for specific email patterns or standard email lookup
    if (email && isValidEmail(email)) {
      if (
        email.includes('guest.') &&
        email.includes('+') &&
        email.includes('@hyatus.com')
      ) {
        const reservationId = this.extractNumber(email);
        if (reservationId) {
          const responseNested = await this.dataSource.query(
            `
              SELECT * FROM reservations
              WHERE user_id = (
                SELECT user_id 
                FROM reservations 
                WHERE reservation_id = ?
              )
            `,
            [reservationId],
          );
          reservations.push(...responseNested);
        }
      } else {
        const response = await this.dataSource.query(
          `SELECT * FROM reservations WHERE email = ?;`,
          [email],
        );
        reservations.push(...response);
      }
    }
    // If a phone number is provided, look for reservations with that phone
    if (phone && isValidPhone(phone)) {
      const responsePhone = await this.dataSource.query(
        'SELECT * FROM reservations WHERE phone = ?',
        [phone],
      );
      reservations.push(...responsePhone);
    }

    // Search contacts table using email or phone and get linked reservations
    const contactSearchConditions = [];
    const contactSearchParams = [];

    // Validate and add email if valid
    if (email && isValidEmail(email)) {
      contactSearchConditions.push(`(type = 'email' AND value = ?)`);
      contactSearchParams.push(email);
    }

    // Validate and add phone if valid
    if (phone && isValidPhone(phone)) {
      contactSearchConditions.push(`(type = 'phone' AND value = ?)`);
      contactSearchParams.push(phone);
    }

    if (contactSearchConditions.length > 0) {
      // Find contacts matching email or phone
      const contactsQuery = `
        SELECT id FROM contacts 
        WHERE ${contactSearchConditions.join(' OR ')}
      `;

      const matchingContacts = await this.dataSource.query(
        contactsQuery,
        contactSearchParams,
      );

      // Get reservations linked to these contacts
      if (matchingContacts.length > 0) {
        const contactIds = matchingContacts.map((c) => c.id);
        const placeholders = contactIds.map(() => '?').join(',');

        const reservationsFromContactsQuery = `
          SELECT r.* FROM reservations r
          INNER JOIN reservation_contacts rc ON r.reservation_id = rc.reservation_id
          WHERE rc.contact_id IN (${placeholders})
        `;

        const reservationsFromContacts = await this.dataSource.query(
          reservationsFromContactsQuery,
          contactIds,
        );

        reservations.push(...reservationsFromContacts);

        // If no reservations found through reservation_contacts, check additional_guest_contacts
        if (reservationsFromContacts.length === 0) {
          const reservationsFromAdditionalGuestsQuery = `
            SELECT r.* FROM reservations r
            INNER JOIN additional_guests ag ON r.reservation_id = ag.reservation_id
            INNER JOIN additional_guest_contacts agc ON ag.id = agc.additional_guest_id
            WHERE agc.contact_id IN (${placeholders})
          `;

          const reservationsFromAdditionalGuests = await this.dataSource.query(
            reservationsFromAdditionalGuestsQuery,
            contactIds,
          );

          reservations.push(...reservationsFromAdditionalGuests);
        }
      }
    }

    // Remove duplicates from the reservations list
    const seen = new Set();
    const uniqueReservations = [];
    for (const res of reservations) {
      const resTuple = JSON.stringify(res); // Convert reservation to string for comparison
      if (!seen.has(resTuple)) {
        seen.add(resTuple);
        uniqueReservations.push(res);
      }
    }
    // Get the nearest reservation if available
    if (uniqueReservations.length > 0) {
      nearestRes = getNearestRes(uniqueReservations, created_at);
    }
    return {
      reservation_id: nearestRes?.reservation_id,
      user_id: nearestRes?.user_id,
    };
  }

  async getReservationInfoById(reservationId: number) {
    const responseReservationId = await this.dataSource.query(
      'SELECT * FROM reservations WHERE reservation_id = ?',
      [reservationId],
    );
    return responseReservationId?.[0]?.user_id;
  }

  extractNumber(email: string) {
    // Find the positions of '+' and '@'
    const plusPos = email.indexOf('+');
    const atPos = email.indexOf('@');

    // Check if both '+' and '@' are present and '+' comes before '@'
    if (plusPos === -1 || atPos === -1 || plusPos > atPos) {
      throw new Error('Invalid email format');
    }

    // Extract the substring between '+' and '@'
    const number = email.substring(plusPos + 1, atPos);
    return number;
  }

  async generateTicketSummary(ticket: ZendeskTicketDocument): Promise<{
    ticketSummary: string | null;
    summaryGeneratedDatetime: Date | null;
  }> {
    let ticketSummary = null;
    let summaryGeneratedDatetime = null;
    const targetField = {
      ticket_id: ticket?.id,
    };

    // Check if the last summary generation timestamp exists
    if (ticket?.summary_generated_datetime) {
      const lastSummaryGenerated = new Date(ticket?.summary_generated_datetime);
      const currentDateTime = new Date();
      const diffHours =
        (currentDateTime.getTime() - lastSummaryGenerated.getTime()) /
        (1000 * 3600);

      if (diffHours > 24) {
        // Generate a new summary if more than 24 hours have passed
        ticketSummary = await this.getAISummary(targetField);
        summaryGeneratedDatetime = new Date();
      } else {
        // Reuse the existing summary and timestamp
        ticketSummary = ticket?.summary || null;
        summaryGeneratedDatetime = new Date(ticket?.summary_generated_datetime);
      }
    } else {
      // Generate a new summary if no timestamp exists
      ticketSummary = await this.getAISummary(targetField);
      summaryGeneratedDatetime = new Date();
    }

    return { ticketSummary, summaryGeneratedDatetime };
  }

  async getZendeskUserSummary(zendeskUserId: number) {
    const response = await this.zendeskUserModel.findOne({
      id: zendeskUserId,
    });

    return response;
  }

  async getUserIdFromReservationId(reservationId: number) {
    const response = await this.dataSource.query(
      'SELECT user_id FROM reservations WHERE reservation_id = ?',
      [reservationId],
    );
    return response?.[0]?.user_id;
  }

  async getConversationHistory(
    query: ConversationHistoryQueryDto,
  ): Promise<ConversationHistoryResponseDto> {
    const {
      search,
      search_mode = SearchMode.HYBRID,
      similarity_threshold = 0.7,
      max_semantic_results = 50,
      user_id,
      reservation_id,
      channels,
      sort_order = SortOrder.DESC,
      start_date,
      end_date,
    } = query;

    // Get user's reservation IDs if user_id is provided
    let userReservationIds: number[] = [];
    if (user_id) {
      const userReservations = await this.dataSource.query(
        'SELECT reservation_id FROM reservations WHERE user_id = ?',
        [user_id],
      );
      userReservationIds = userReservations.map((res) => res.reservation_id);
    }
    // Build the ticket filter
    const ticketFilter: any = {};

    if (user_id && reservation_id && reservation_id !== 'all') {
      // Filter by specific reservation within user's reservations
      if (userReservationIds.includes(reservation_id)) {
        ticketFilter.reservation_id = +reservation_id;
      } else {
        // Reservation doesn't belong to user, return empty results
        return {
          tickets: [],
          available_channels: [],
          available_reservation_ids: [],
          total: 0,
        };
      }
    } else if (user_id && (reservation_id === 'all' || !reservation_id)) {
      // Filter by all user's reservations
      if (userReservationIds.length > 0) {
        ticketFilter.reservation_id = {
          $in: userReservationIds.map((r) => +r),
        };
      } else {
        // User has no reservations, return empty results
        return {
          tickets: [],
          available_channels: [],
          available_reservation_ids: [],
          total: 0,
        };
      }
    } else if (reservation_id && reservation_id !== 'all') {
      // Filter by specific reservation (legacy behavior)
      ticketFilter.reservation_id = +reservation_id;
    }

    if (start_date || end_date) {
      ticketFilter.created_at = {};
      if (start_date) {
        ticketFilter.created_at.$gte = new Date(start_date);
      }
      if (end_date) {
        ticketFilter.created_at.$lte = new Date(end_date);
      }
    }

    const sortField = 'last_comment_at';
    const sortDirection = sort_order === SortOrder.ASC ? 1 : -1;

    // Use aggregation pipeline for better performance
    const pipeline = [
      { $match: ticketFilter },
      { $sort: { [sortField]: sortDirection as 1 | -1 } },
      {
        $project: {
          id: 1,
          reservation_id: 1,
          requester_email: 1,
          requester_phone: 1,
          created_at: 1,
          last_comment_at: 1,
          hyatus_user_id: 1,
        },
      },
    ];
    const tickets = await this.zendeskTicketModel.aggregate(pipeline);
    const totalTickets = tickets.length;

    if (tickets.length === 0) {
      return {
        tickets: [],
        available_channels: [],
        available_reservation_ids: [],
        total: totalTickets,
      };
    }

    // Get ticket IDs for parallel processing
    const ticketIds = tickets.map((ticket) => ticket.id);

    // Determine the effective user_id for fetching available channels and reservation IDs
    let effectiveUserId: number | null = user_id || null;

    if (!effectiveUserId && reservation_id && reservation_id !== 'all') {
      const userResult = await this.dataSource.query(
        'SELECT user_id FROM reservations WHERE reservation_id = ?',
        [reservation_id],
      );
      effectiveUserId = userResult?.[0]?.user_id || null;
    }

    // Build comment filter
    const commentFilter: any = {
      ticket_id: { $in: ticketIds },
    };

    // Filter by messaging channels if specified
    if (channels && channels.length > 0) {
      commentFilter['via.channel'] = { $in: channels };
    }

    // Handle different search modes
    let semanticCommentIds: number[] = [];

    if (search) {
      if (
        search_mode === SearchMode.SEMANTIC ||
        search_mode === SearchMode.HYBRID
      ) {
        // Perform semantic search using embeddings
        semanticCommentIds = await this.performSemanticSearch(
          search,
          ticketIds,
          similarity_threshold,
          max_semantic_results,
        );
      }

      if (
        search_mode === SearchMode.SIMPLE ||
        search_mode === SearchMode.HYBRID
      ) {
        // Traditional regex search
        const regexFilter = {
          $or: [
            { body: { $regex: search, $options: 'i' } },
            { plain_body: { $regex: search, $options: 'i' } },
          ],
        };

        if (search_mode === SearchMode.HYBRID) {
          if (semanticCommentIds.length > 0) {
            // Combine semantic and regex results
            commentFilter.$or = [
              { id: { $in: semanticCommentIds } },
              regexFilter,
            ];
          } else {
            // Fallback to regex if semantic search returns no results
            Object.assign(commentFilter, regexFilter);
          }
        } else if (search_mode === SearchMode.SIMPLE) {
          Object.assign(commentFilter, regexFilter);
        }
      } else if (search_mode === SearchMode.SEMANTIC) {
        if (semanticCommentIds.length > 0) {
          // Only semantic search results
          commentFilter.id = { $in: semanticCommentIds };
        } else {
          // No semantic results found, return empty results
          commentFilter.id = { $in: [] };
        }
      }
    }

    // Execute all queries in parallel for better performance
    const [comments, availableChannels, availableReservationIds] =
      await Promise.all([
        // Get comments
        this.zendeskCommentModel
          .find(commentFilter)
          .sort({ created_at: -1 })
          .select(
            'id ticket_id body plain_body public created_at via author_id',
          )
          .populate('author_id', 'name email')
          .lean(),

        // Get available channels (only if effectiveUserId exists)
        effectiveUserId
          ? this.getAvailableChannels(effectiveUserId)
          : Promise.resolve([]),

        // Get available reservation IDs (only if effectiveUserId exists)
        effectiveUserId
          ? this.getAvailableReservationIdsWithAll(effectiveUserId)
          : Promise.resolve([]),
      ]);

    // Group comments by ticket_id
    const commentsByTicket = comments.reduce((acc, comment) => {
      if (!acc[comment.ticket_id]) {
        acc[comment.ticket_id] = [];
      }
      acc[comment.ticket_id].push(comment);
      return acc;
    }, {});

    // If search is specified, filter tickets to only include those with matching comments
    let filteredTickets = tickets;
    if (search) {
      filteredTickets = tickets.filter(
        (ticket) =>
          commentsByTicket[ticket.id] && commentsByTicket[ticket.id].length > 0,
      );
    }

    // Combine tickets with their comments and map to DTO structure
    const ticketsWithComments = filteredTickets.map((ticket) => {
      const zendeskTicketUrl = `https://hyatusstays.zendesk.com/agent/tickets/${ticket.id}`;

      return {
        id: ticket.id,
        reservation_id: ticket.reservation_id,
        requester_email: ticket.requester_email,
        requester_phone: ticket.requester_phone,
        created_at: ticket.created_at,
        last_comment_at: ticket.last_comment_at,
        zendesk_ticket_url: zendeskTicketUrl,
        comments: commentsByTicket[ticket.id] || [],
      };
    });

    return {
      tickets: ticketsWithComments,
      total: search ? filteredTickets.length : totalTickets,
      available_channels: availableChannels,
      available_reservation_ids: availableReservationIds,
    };
  }

  private async getAvailableChannels(user_id: number): Promise<string[]> {
    // Use direct query instead of expensive $lookup aggregation
    const userTickets = await this.zendeskTicketModel
      .find({ hyatus_user_id: user_id })
      .select('id')
      .lean();

    if (userTickets.length === 0) return [];

    const ticketIds = userTickets.map((t) => t.id);

    const channels = await this.zendeskCommentModel.distinct('via.channel', {
      ticket_id: { $in: ticketIds },
    });

    return channels.filter((channel) => channel).sort();
  }

  async getUserAiSummary(user_id: number) {
    // Get user's reservation IDs from the SQL database
    const userReservations = await this.dataSource.query(
      'SELECT reservation_id FROM reservations WHERE user_id = ?',
      [user_id],
    );
    const userReservationIds = userReservations.map(
      (res) => res.reservation_id,
    );

    if (userReservationIds.length === 0) {
      return {
        summary: 'No reservations found for this user.',
        ticket_count: 0,
        reservation_count: 0,
      };
    }

    // Get all tickets for the user across all their reservations
    const tickets = await this.zendeskTicketModel
      .find({
        reservation_id: { $in: userReservationIds.map((r) => +r) },
      })
      .lean();

    if (!tickets || tickets.length === 0) {
      return {
        summary: 'No tickets found for this user.',
        ticket_count: 0,
        reservation_count: 0,
      };
    }

    // Get unique reservation count
    const uniqueReservations = new Set(
      tickets.map((ticket) => ticket.reservation_id),
    );

    // Use the same approach as getAISummary method
    const summary = await this.zendeskCommentsAiSummaryService.aiSummary({
      customPromptFieldType: CustomPromptFieldType.Static,
      returnDataOnly: false,
      truncateData: true,
      aiPromptType: AiPromptType.Summary,
      textformat: TextFormatAI.JSON,
      secret: keys.zendeskCommentSecret,
      max_comment_token: 60000,
      returnFields: [ReturnFields.commentsInfo],
      hyatus_user_id: user_id,
      customPrompt:
        'Please provide a concise, well-formatted summary of all conversations and messages for this user. Focus only on the key topics discussed, main issues raised, and resolutions provided. Format the response using HTML markup with proper headings (<h3>), bullet points (<ul><li>), and paragraphs (<p>) for better frontend rendering. Use bold text (<strong>) for emphasis and line breaks (<br>) where needed. Avoid including technical details, reservation metadata, or system information - focus purely on the conversation content and customer interactions. Structure the output with clear sections like "Key Issues", "Resolutions Provided", and "Overall Summary".',
    });

    return {
      summary: summary,
      ticket_count: tickets.length,
      reservation_count: uniqueReservations.size,
      user_id: user_id,
    };
  }

  private async getAvailableReservationIdsWithAll(
    user_id: number,
  ): Promise<(number | string)[]> {
    const reservationIds = await this.zendeskTicketModel.distinct(
      'reservation_id',
      {
        hyatus_user_id: user_id,
        reservation_id: { $ne: null },
      },
    );

    const filteredIds = reservationIds.filter((id) => id).sort((a, b) => b - a);

    // Add 'all' option at the beginning if user has reservations
    if (filteredIds.length > 0) {
      return ['all', ...filteredIds];
    }

    return filteredIds;
  }

  /**
   * Performs semantic search on comments using OpenAI embeddings
   * @param searchQuery The search query
   * @param ticketIds Array of ticket IDs to search within
   * @param similarityThreshold Minimum similarity score (0-1)
   * @param maxResults Maximum number of results to return
   * @returns Array of comment IDs that match semantically
   */
  private async performSemanticSearch(
    searchQuery: string,
    ticketIds: number[],
    similarityThreshold: number = 0.7,
    maxResults: number = 50,
  ): Promise<number[]> {
    try {
      // Get all comments for the given tickets
      const comments = await this.zendeskCommentModel
        .find({
          ticket_id: { $in: ticketIds },
          $or: [
            { body: { $exists: true, $ne: null } },
            { plain_body: { $exists: true, $ne: null } },
          ],
        })
        .select('id ticket_id body plain_body')
        .lean();

      if (comments.length === 0) {
        return [];
      }

      // Prepare texts and metadata for vector search
      const texts = comments.map((comment) => {
        // Use plain_body if available, otherwise use body, clean HTML if needed
        const text = comment.plain_body || comment.body || '';
        return text.replace(/<[^>]*>/g, '').trim(); // Remove HTML tags
      });

      const metadata = comments.map((comment) => ({
        id: comment.id,
        ticket_id: comment.ticket_id,
      }));

      // Create vector store and perform similarity search
      const vectorStore = await FaissStore.fromTexts(
        texts,
        metadata,
        this.embeddings,
      );

      const searchResults = await vectorStore.similaritySearchWithScore(
        searchQuery,
        maxResults,
      );

      // Filter by similarity threshold and extract comment IDs
      const matchingCommentIds = searchResults
        .filter(([, score]) => score >= similarityThreshold)
        .map(([result]) => result.metadata.id)
        .filter((id, index, self) => self.indexOf(id) === index); // Remove duplicates

      return matchingCommentIds;
    } catch (error) {
      console.error('Error performing semantic search:', error);
      // Fallback to empty array if semantic search fails
      return [];
    }
  }

  /**
   * Clean up duplicate comments for a ticket
   * Prioritizes traditional comments over conversation events
   */
  async cleanupDuplicateComments(ticketId: number): Promise<void> {
    try {
      // Get all comments for this ticket
      const allComments = await this.zendeskCommentModel
        .find({
          ticket_id: Number(ticketId),
        })
        .sort({ created_at: 1 }); // Sort by creation time

      // Group comments by potential duplicates
      const duplicateGroups = new Map<string, any[]>();

      allComments.forEach((comment) => {
        // Create a key based on content and timestamp
        const contentKey = (comment.plain_body || comment.body || '')
          .trim()
          .toLowerCase();
        const timeKey = Math.floor(
          new Date(comment.created_at).getTime() / 1000,
        ); // Round to seconds
        const groupKey = `${contentKey}_${timeKey}`;

        if (!duplicateGroups.has(groupKey)) {
          duplicateGroups.set(groupKey, []);
        }
        duplicateGroups.get(groupKey).push(comment);
      });

      // Find and remove duplicates, keeping the best version
      const idsToDelete = [];

      for (const [groupKey, duplicates] of duplicateGroups) {
        if (duplicates.length > 1) {
          console.log(
            `Found ${duplicates.length} duplicates for ticket ${ticketId}:`,
            groupKey,
          );

          // Sort duplicates by priority:
          // 1. Traditional comments (have audit_id) first
          // 2. Then by creation time (older first)
          duplicates.sort((a, b) => {
            // Prioritize traditional comments (with audit_id)
            if (a.audit_id && !b.audit_id) return -1;
            if (!a.audit_id && b.audit_id) return 1;

            // If both are the same type, prefer older ones
            return (
              new Date(a.created_at).getTime() -
              new Date(b.created_at).getTime()
            );
          });

          // Keep the first one (highest priority), mark others for deletion
          const toKeep = duplicates[0];
          const toDelete = duplicates.slice(1);

          console.log(
            `Keeping comment ${toKeep.id}, deleting ${toDelete.length} duplicates`,
          );
          idsToDelete.push(...toDelete.map((d) => d._id));
        }
      }

      // Delete the duplicates
      if (idsToDelete.length > 0) {
        const deleteResult = await this.zendeskCommentModel.deleteMany({
          _id: { $in: idsToDelete },
        });
        console.log(
          `Cleaned up ${deleteResult.deletedCount} duplicate comments for ticket ${ticketId}`,
        );
      }
    } catch (error) {
      console.error(
        `Error cleaning up duplicates for ticket ${ticketId}:`,
        error.message,
      );
      // Don't throw error to avoid breaking the main flow
    }
  }

  /**
   * Call the conversation identification API to get reservation data for a ticket
   * @param ticketId - The Zendesk ticket ID
   * @returns Promise with the API response data
   */
  async identifyConversationReservation(
    ticketId: string | number,
  ): Promise<any> {
    const url =
      'https://fast.gptpricing.com/conversation/identify-conversation-reservation';

    try {
      const response = await firstValueFrom(
        this.httpService.post(url, '', {
          params: {
            ticket_id: ticketId,
          },
          headers: {
            accept: 'application/json',
          },
          timeout: 30000, // 30 seconds timeout
        }),
      );

      return response.data;
    } catch (error) {
      throw new BadRequestException(
        `Failed to identify conversation reservation for ticket ${ticketId}: ${error.message}`,
      );
    }
  }

  /**
   * Process conversation identification response and update ticket with reservation data
   * @param ticketId - The Zendesk ticket ID
   * @param responseData - The response from the identification API
   * @returns Promise with the processed reservation ID or null
   */
  async processConversationIdentificationResponse(
    ticketId: number,
    responseData: any,
  ): Promise<number | null> {
    try {
      // Save the full response to the database
      await this.zendeskTicketModel.updateOne(
        { id: ticketId },
        {
          $set: {
            conversation_identification_response: responseData,
            conversation_identification_updated_at: new Date(),
          },
        },
      );

      // Process the response to extract reservation ID
      if (Array.isArray(responseData) && responseData.length > 0) {
        const firstItem = responseData[1];

        if (
          firstItem.confirmed_reservations &&
          Array.isArray(firstItem.confirmed_reservations)
        ) {
          const confirmedReservations = firstItem.confirmed_reservations;

          if (confirmedReservations.length === 1) {
            // Single confirmed reservation - use its reservation_id
            const reservationId = parseInt(
              confirmedReservations[0].reservation_id,
            );

            // Update the ticket with the reservation ID
            await this.zendeskTicketModel.updateOne(
              { id: ticketId },
              { $set: { reservation_id: reservationId } },
            );

            // Map ticket contacts to reservation with secondary_mapping=true
            try {
              const mappingResult = await this.mapTicketContactsToReservation(
                ticketId,
                reservationId.toString(),
              );
              console.log(`AI Classification - ${mappingResult.message}`);
            } catch (mappingError) {
              console.error(
                `Failed to map ticket contacts for AI classified ticket ${ticketId}:`,
                mappingError,
              );
              // Don't fail the classification if contact mapping fails
            }

            return reservationId;
          } else if (confirmedReservations.length > 1) {
            // Multiple confirmed reservations - don't set a specific reservation_id
            // but save the response for manual review
            console.log(
              `Multiple confirmed reservations found for ticket ${ticketId}. Manual review required.`,
            );
            return null;
          }
        }
      }

      return null;
    } catch (error) {
      throw new BadRequestException(
        `Failed to process conversation identification response for ticket ${ticketId}: ${error.message}`,
      );
    }
  }

  /**
   * Check if a Zendesk user name appears to be generic or auto-generated
   * Generic names typically include:
   * - Phone numbers (various formats)
   * - Call/SMS/message patterns
   * - Very short names (likely placeholders)
   */
  private isGenericZendeskUserName(name: string | undefined | null): boolean {
    if (!name || name.trim().length === 0) {
      return true;
    }

    const trimmed = name.trim();

    // Pattern 1: Names that look like phone numbers
    // e.g., "+1 234 567 8900", "(234) 567-8900", "234-567-8900"
    const phoneLikePattern = /^[\+\d\s\-\(\)]{7,}$/;
    if (phoneLikePattern.test(trimmed)) {
      return true;
    }

    // Pattern 2: Names containing call/SMS/message patterns
    const callSmsPattern = /(call|sms|message|text|voicemail)/i;
    if (callSmsPattern.test(trimmed)) {
      return true;
    }

    // Pattern 3: Very short names (likely not real names)
    if (trimmed.length <= 2) {
      return true;
    }

    // Pattern 4: Generic placeholder names
    const genericPlaceholders = [
      'guest',
      'user',
      'unknown',
      'unnamed',
      'no name',
      'n/a',
    ];
    const lowerName = trimmed.toLowerCase();
    for (const placeholder of genericPlaceholders) {
      if (
        lowerName === placeholder ||
        lowerName.startsWith(placeholder + ' ')
      ) {
        return true;
      }
    }

    return false;
  }

  /**
   * Check if a ticket subject appears to be auto-generated
   * Auto-generated subjects typically include:
   * - "call from [phone number]"
   * - "SMS from [phone number]"
   * - "Message from [phone number]"
   * - Phone numbers with various formats
   * - Very short generic subjects
   */
  private isAutoGeneratedSubject(subject: string): boolean {
    if (!subject || subject.trim().length === 0) {
      return true;
    }

    const lowerSubject = subject.toLowerCase().trim();

    // Pattern 1: "call from", "sms from", "message from" followed by number
    const callSmsPattern = /(call|sms|message|text|voicemail)/i;

    if (callSmsPattern.test(lowerSubject)) {
      return true;
    }

    // Pattern 2: Subject is mostly just a phone number (with various formats)
    // e.g., "234-123-123", "+1 234 123 1234", "(234) 123-1234"
    const phoneOnlyPattern = /^[\+\d\s\-\(\)]{10,}$/;
    if (phoneOnlyPattern.test(subject.trim())) {
      return true;
    }

    // Pattern 3: Generic auto-generated phrases
    const autoGeneratedPhrases = [
      'new ticket',
      'incoming call',
      'incoming message',
      'missed call',
      'voicemail from',
      'new message',
      'untitled',
      'no subject',
    ];

    for (const phrase of autoGeneratedPhrases) {
      if (lowerSubject === phrase || lowerSubject.startsWith(phrase + ' ')) {
        return true;
      }
    }

    // Pattern 4: Very short subjects (likely auto-generated or placeholder)
    if (subject.trim().length < 5) {
      return true;
    }

    return false;
  }
}
