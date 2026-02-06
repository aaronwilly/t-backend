import { BadRequestException, Injectable } from '@nestjs/common';
import { ZendeskUserService } from 'src/zendesk-user/zendesk-user.service';
import {
  ZendeskComment,
  ZendeskCommentDocument,
} from './schemas/zendesk-comments.schema';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  ZendeskTicket,
  ZendeskTicketDocument,
} from './schemas/zendesk-tickets.schema';
import OpenAI from 'openai';
import { keys } from 'src/configs/keys';
import {
  ZendeskUser,
  ZendeskUserDocument,
} from 'src/zendesk-user/schemas/zendesk-users.schema';
import { ZendeskApiService } from 'src/zendesk-api/zendesk-api.service';
import { DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  AiPromptType,
  CustomPromptFieldType,
  FindCommentsSummaryQueryDto,
  ReturnFields,
} from './dto/find-comments.dto';
import { FaissStore } from '@langchain/community/vectorstores/faiss';
import { OpenAIEmbeddings } from '@langchain/openai';
import { getChatInstructions } from 'src/sanity/queries';

const embeddings = new OpenAIEmbeddings({
  model: 'text-embedding-3-small',
});

const client = new OpenAI({
  apiKey: keys.openAI.apiKey,
});

const modelSettings = {
  model: 'gpt-4o',
  temperature: 0.0,
};

const DEFAULT_TICKET_SUBJECT_PROMPT = `You are a helpful assistant that creates concise, accurate ticket subjects. 
Generate a clear subject line (maximum 100 characters) that summarizes the main issue or request in the conversation.
The subject should be professional, specific, and capture the key topic.
Do not include phrases like "Ticket about" or "Issue with" - just state the topic directly.

IMPORTANT: Comments are marked as [Public] or [Private]. Base your subject ONLY on [Public] comments. 
Do not include any information from [Private] comments in the subject line, as subjects are visible to all ticket participants.
If only private comments exist, create a generic subject like "Support Request" or "Customer Inquiry".

Return only the subject line, nothing else.`;

@Injectable()
export class ZendeskCommentsAiSummaryService {
  constructor(
    private zendeskUserService: ZendeskUserService,
    @InjectModel(ZendeskComment.name, 'zendesk')
    private zendeskCommentModel: Model<ZendeskCommentDocument>,
    @InjectModel(ZendeskTicket.name, 'zendesk')
    private zendeskTicketModel: Model<ZendeskTicketDocument>,
    @InjectModel(ZendeskUser.name, 'zendesk')
    private zendeskUserModel: Model<ZendeskUserDocument>,
    private zendeskApiService: ZendeskApiService,
    @InjectDataSource() private dataSource: DataSource,
  ) {}

  private async getTicketSubjectInstruction(): Promise<string | null> {
    try {
      const query = `
        SELECT instruction
        FROM ai_instructions
        WHERE title = ? AND status = 'active'
        ORDER BY created_at DESC
        LIMIT 1
      `;
      const rows = await this.dataSource.query(query, [
        'Zendesk Ticket Subject',
      ]);
      if (rows && rows.length > 0 && rows[0].instruction) {
        return rows[0].instruction as string;
      }
      return null;
    } catch (error) {
      console.error(
        'Error fetching ticket subject instruction from ai_instructions:',
        error,
      );
      return null;
    }
  }

  async aiSummary(
    query: FindCommentsSummaryQueryDto,
    customUserField: { [key: string]: any } = null,
  ) {
    if (!query.returnFields) {
      throw new BadRequestException('returnFields is required');
    }
    // Check if user requesting for not realtime summary and summary exists then return the summary
    // if (
    //   query.aiPromptType == AiPromptType.Summary &&
    //   !query.customPrompt &&
    //   !(query.realtimeSummary?.toString() == 'true') &&
    //   !(query.returnDataOnly?.toString() == 'true')
    // ) {
    //   const summary = await this.getAlreadyGeneratedSummary(query);
    //   if (summary) return summary;
    // }

    const fullUserInfo = {
      tickets: [],
      ...(query.returnFields &&
        query.returnFields.includes(ReturnFields.reservationInfo) && {
          reservationInfos: [],
        }),
      ...(query.returnFields &&
        query.returnFields.includes(ReturnFields.feedbackWithReview) && {
          feedbacks: [],
        }),
    };

    // Starts::::: Add all the tickets for the user by reservation_id or zendesk_user_id or hyatus_user_id
    if (query.ticket_id) {
      const tickets = await this.zendeskTicketModel.aggregate(
        this.getCommentQuery(
          {
            $match: { id: Number(query.ticket_id) },
          },
          query,
        ),
      );
      fullUserInfo.tickets = tickets;
    } else if (query.reservation_id) {
      const tickets = await this.zendeskTicketModel.aggregate(
        this.getCommentQuery(
          {
            $match: { reservation_id: Number(query.reservation_id) },
          },
          query,
        ),
      );
      fullUserInfo.tickets = tickets;
    } else if (query.zendesk_user_id) {
      const userId = await this.zendeskUserModel.findOne({
        id: { $in: query.zendesk_user_id },
      });
      if (!userId) {
        throw new BadRequestException('User not found');
      }
      const tickets = await this.zendeskTicketModel.aggregate(
        this.getCommentQuery(
          {
            $match: { requester_id: userId._id },
          },
          query,
        ),
      );
      fullUserInfo.tickets = tickets;
    } else if (query.hyatus_user_id) {
      // Determine the query object based on 'customUserField' properties

      let tickets = [];
      // Fetch all matching tickets
      if (customUserField?.requester_name) {
        tickets = await this.zendeskTicketModel
          .aggregate(
            this.getCommentQuery(
              {
                $search: {
                  index: 'zendesk-tickets',
                  text: {
                    query: customUserField?.requester_name,
                    path: 'requester_name',
                  },
                },
              },
              query,
            ),
          )
          .limit(5);
      } else if (customUserField?.requester_phone) {
        const phone = customUserField?.requester_phone.trim();
        tickets = await this.zendeskTicketModel.aggregate(
          this.getCommentQuery(
            {
              $match: {
                requester_phone: phone.startsWith('+') ? phone : `+${phone}`,
              },
            },
            query,
          ),
        );
      } else {
        tickets = await this.zendeskTicketModel.aggregate(
          this.getCommentQuery(
            {
              $match: { hyatus_user_id: Number(query.hyatus_user_id) },
            },
            query,
          ),
        );
      }
      fullUserInfo.tickets = tickets;
    } else {
      // Query comments directly and return as comments array
      // Step 1: Find tickets that have comments within the date range
      const ticketMatchConditions: any = {};
      if (query.startDate || query.endDate) {
        ticketMatchConditions.created_at = {
          ...(query.startDate && {
            $gte: new Date(query.startDate),
          }),
          ...(query.endDate && {
            $lte: new Date(query.endDate),
          }),
        };
      }

      // Get ticket IDs that have comments in the date range
      const ticketsWithNewComments = await this.zendeskCommentModel.aggregate([
        {
          $match: ticketMatchConditions,
        },
        {
          $group: {
            _id: '$ticket_id',
          },
        },
      ]);

      const ticketIds = ticketsWithNewComments.map((ticket) => ticket._id);

      if (ticketIds.length === 0) {
        return {
          tickets: [],
        };
      }

      // Step 2: Get ALL comments for these tickets, marking new ones
      const startDate = query.startDate ? new Date(query.startDate) : null;
      const endDate = query.endDate ? new Date(query.endDate) : null;

      const ticketsWithComments = await this.zendeskCommentModel.aggregate([
        {
          $match: {
            ticket_id: { $in: ticketIds },
          },
        },
        {
          $lookup: {
            from: 'zendeskusers',
            localField: 'author_id',
            foreignField: '_id',
            as: 'author',
          },
        },
        {
          $addFields: {
            new: {
              $and: [
                ...(startDate
                  ? [{ $gte: ['$created_at', startDate] }]
                  : [true]),
                ...(endDate ? [{ $lte: ['$created_at', endDate] }] : [true]),
              ],
            },
          },
        },
        {
          $project: {
            _id: 0,
            ticket_id: 1,
            created_at: 1,
            body: 1,
            new: 1,
            author: {
              $let: {
                vars: {
                  authorData: { $arrayElemAt: ['$author', 0] },
                },
                in: {
                  name: '$$authorData.name',
                  role: '$$authorData.role',
                  zendesk_user_id: '$$authorData.id',
                },
              },
            },
          },
        },
        {
          $sort: { ticket_id: 1, created_at: 1 },
        },
        {
          $group: {
            _id: '$ticket_id',
            comments: {
              $push: {
                body: '$body',
                created_at: '$created_at',
                new: '$new',
                author: '$author',
              },
            },
          },
        },
        {
          $lookup: {
            from: 'zendesktickets',
            localField: '_id',
            foreignField: 'id',
            as: 'ticket_info',
          },
        },
        {
          $project: {
            _id: 0,
            ticket_id: '$_id',
            reservation_id: {
              $arrayElemAt: ['$ticket_info.reservation_id', 0],
            },
            ticket_status: {
              $arrayElemAt: ['$ticket_info.status', 0],
            },
            comments: 1,
          },
        },
        {
          $sort: { ticket_id: 1 },
        },
      ]);

      // Transform the data structure to remove author data from comments and create zendesk_users array
      const transformedTickets = ticketsWithComments.map((ticket) => {
        const zendeskUsers = new Map();

        // Extract unique zendesk users and remove author data from comments
        const transformedComments = ticket.comments.map((comment) => {
          // Store user data in the map
          if (comment.author && comment.author.zendesk_user_id) {
            zendeskUsers.set(comment.author.zendesk_user_id, {
              name: comment.author.name,
              role: comment.author.role,
              zendesk_user_id: comment.author.zendesk_user_id,
            });
          }

          // Return comment without author data, keeping only zendesk_user_id
          return {
            body: comment.body,
            created_at: comment.created_at,
            new: comment.new,
            zendesk_user_id: comment.author?.zendesk_user_id || null,
          };
        });

        return {
          ticket_id: ticket.ticket_id,
          reservation_id: ticket.reservation_id,
          status: ticket.ticket_status,
          comments: transformedComments,
          zendesk_users: Array.from(zendeskUsers.values()),
        };
      });

      return {
        tickets: transformedTickets,
      };
    }
    // Ends::::: Add all the tickets for the user by reservation_id or zendesk_user_id or hyatus_user_id

    // Add logs and reservation info
    const reservations = new Set(
      query.reservation_id ? [Number(query.reservation_id)] : [],
    );
    let uniqueLogs = [];
    fullUserInfo.tickets.forEach((ticket) => {
      if (!reservations.has(ticket.reservation_id)) {
        reservations.add(ticket.reservation_id);
      }
    });

    // If the user has reservations, fetch logs
    if (
      query.returnFields &&
      query.returnFields.includes(ReturnFields.logsInfo)
    ) {
      if (reservations.size > 0) {
        const reservationLogs = await this.getLogsByReservationId(
          Array.from(reservations),
        );
        uniqueLogs = reservationLogs;
      }
    }
    // If the user has reservations, fetch reservation info
    if (
      query.returnFields &&
      query.returnFields.includes(ReturnFields.reservationInfo)
    ) {
      if (reservations.size > 0) {
        const reservationInfo = await this.getReservervationInfoByReservationId(
          Array.from(reservations),
        );

        const cleanReservationInfo = this.cleanArray(reservationInfo);
        fullUserInfo.reservationInfos = cleanReservationInfo;
      }
    }
    // If user has reservations, fetch feedback
    if (
      query.returnFields &&
      query.returnFields.includes(ReturnFields.feedbackWithReview)
    ) {
      if (reservations.size > 0) {
        const feedback = await Promise.all(
          Array.from(reservations).map(
            async (reservation) =>
              await this.getFeedbackByReservationId(reservation),
          ),
        );
        fullUserInfo.feedbacks = feedback;
      }
    }

    // Total token budget: 60,000
    if (query.truncateData && query.truncateData.toString() === 'true') {
      const totalTokenBudget =
        query.returnFields.includes(ReturnFields.reservationInfo) &&
        query.returnFields.includes(ReturnFields.logsInfo) &&
        query.returnFields.includes(ReturnFields.commentsInfo)
          ? 80000
          : 100000;
      const commentTokenBudget = query.max_comment_token
        ? Number(query.max_comment_token)
        : 60000;

      const logTokenBudget = totalTokenBudget - commentTokenBudget;

      if (
        query.returnFields &&
        query.returnFields.includes(ReturnFields.commentsInfo)
      ) {
        const comments = [];
        const removeExtraFields = fullUserInfo.tickets.map((e) => {
          delete e.requester_id;
          delete e._id;
          delete e.last_comment_at;
          delete e.old_classification_reservation_id;
          delete e.updated_at;
          delete e.__v;
          comments.push(...e.comments);
          delete e.comments;

          return {
            ...e,
          };
        });
        const mappedComments = comments
          .sort(
            (a, b) =>
              new Date(b.created_at).getTime() -
              new Date(a.created_at).getTime(),
          )
          .map((e) => ({
            ticket_id: e.ticket_id,
            body: e.body,
            author: e.author,
            sender_role: e.sender_role,
            zendesk_user_id: e.zendesk_user_id,
          }));

        const commentWithinLimit = this.selectMessagesWithinLimit(
          mappedComments,
          commentTokenBudget,
        );
        const mappedTickets = this.mapCommentsToTickets(
          removeExtraFields,
          commentWithinLimit,
        );
        fullUserInfo.tickets = mappedTickets;
        // fullUserInfo.tickets = this.getCommentsWithinLimit(
        //   removeExtraFields,
        //   commentTokenBudget,
        // );
        console.log(
          'Total comments Length result: ',
          fullUserInfo.tickets.reduce((totalLength, ticket) => {
            const ticketLength = ticket.comments
              ?.map((comment) => comment.body?.length || 0)
              .reduce((sum, length) => sum + length, 0);
            return totalLength + (ticketLength || 0);
          }, 0),
        );
      }

      if (
        query.returnFields &&
        query.returnFields.includes(ReturnFields.logsInfo)
      ) {
        const truncatedLogs = this.getLogsWithinLimit(
          uniqueLogs,
          logTokenBudget,
        );
        uniqueLogs = [...truncatedLogs];
      }
    }

    // Add logs to the response
    if (uniqueLogs.length > 0 && query.returnDataOnly.toString() == 'true') {
      fullUserInfo.tickets = fullUserInfo.tickets.map((ticket) => {
        const matchingLogs = uniqueLogs.filter(
          (log) => log.key === ticket.reservation_id.toString(),
        );
        return {
          ...ticket,
          logs: matchingLogs, // Add the matching logs to the ticket
        };
      });
    }

    // Exclude initial summary and summary_generated_datetime fields
    fullUserInfo.tickets = fullUserInfo.tickets.map((ticket) =>
      this.excludeFields(ticket, ['summary', 'summary_generated_datetime']),
    );

    // Return data only if requested
    if (
      (query.returnDataOnly && query.returnDataOnly?.toString() == 'true') ||
      query.customPrompt
    ) {
      const allComments = [];
      const allTickets = [];

      // Extract all comments from tickets
      for (const ticket of fullUserInfo.tickets) {
        const temp = { ...ticket };
        temp.comments?.map((c) => {
          allComments.push(c);
        });
        delete temp.comments;
        allTickets.push(temp);
      }

      const data = {
        ...(query.customPrompt
          ? { tickets: fullUserInfo.tickets }
          : query.returnFields &&
            query.returnFields.includes(ReturnFields.ticketsInfo) && {
              tickets: allTickets,
            }),
        ...(query.returnFields &&
          query.returnFields.includes(ReturnFields.commentsInfo) && {
            comments: allComments,
          }),
        ...(query.returnFields &&
          query.returnFields.includes(ReturnFields.reservationInfo) && {
            reservationInfos: fullUserInfo.reservationInfos,
          }),
        ...(query.returnFields &&
          query.returnFields.includes(ReturnFields.feedbackWithReview) && {
            feedbacks: fullUserInfo.feedbacks,
          }),
      };
      if (query.customPrompt) {
        return await this.getCustomPromptQuestion(
          query,
          data,
          uniqueLogs,
          fullUserInfo.feedbacks,
        );
      }
      return data;
    }

    // Format fullUserInfo into a string for ChatGPT
    const formattedData = `Here is the related information:\n\nTickets:\n${fullUserInfo.tickets
      .map((ticket) => JSON.stringify(ticket))
      .join('\n')}${
      uniqueLogs.length > 0
        ? `\n\nLogs:\n${uniqueLogs.map((log) => JSON.stringify(log)).join('\n')}`
        : ''
    }${
      fullUserInfo?.reservationInfos &&
      fullUserInfo?.reservationInfos?.length > 0 &&
      fullUserInfo.reservationInfos
        ? `\n\nReservation Infos:\n${fullUserInfo.reservationInfos
            .map((reservationInfo) => JSON.stringify(reservationInfo))
            .join('\n')}`
        : ''
    }${
      fullUserInfo?.feedbacks &&
      fullUserInfo?.feedbacks?.length > 0 &&
      fullUserInfo.feedbacks
        ? `\n\nFeedbacks:\n${fullUserInfo.feedbacks
            .map((feedback) => JSON.stringify(feedback))
            .join('\n')}`
        : ''
    }\n\n`;
    // ${formattedData}
    try {
      const response = await client.chat.completions.create({
        // @ts-expect-error - The response type is not defined in the OpenAI SDK
        messages: await this.getSystemPrompt(query, formattedData),
        ...modelSettings,
      });
      // // if ai prompt type is summary then save the summary with those tickets
      // await Promise.all(
      //   fullUserInfo.tickets.map(async (ticket) => {
      //     await this.saveSummaryWithTickets(
      //       ticket,
      //       response.choices[0].message.content,
      //     );
      //   }),
      // );
      return response.choices[0].message.content;
    } catch (e) {
      throw new BadRequestException(
        `Couldn't generate the response. Maybe the input is too long. Please truncate the data and try again. ${e}`,
      );
    }
  }

  excludeFields(ticket: ZendeskTicketDocument, fieldsToExclude: string[]) {
    fieldsToExclude.forEach((field) => {
      delete ticket[field];
    });
    return ticket;
  }

  async saveSummaryWithTickets(ticket: ZendeskTicketDocument, summary: string) {
    const ticketData = await this.zendeskTicketModel.findOne({
      id: ticket.id,
    });
    ticketData.summary = summary;
    ticketData.summary_generated_datetime = new Date();
    await ticketData.save();
  }

  async getAlreadyGeneratedSummary(query: FindCommentsSummaryQueryDto) {
    let targetField = {};
    if (query.hyatus_user_id) {
      targetField = { hyatus_user_id: query.hyatus_user_id };
    } else if (query.reservation_id) {
      targetField = { reservation_id: query.reservation_id };
    } else if (query.zendesk_user_id) {
      targetField = { zendesk_user_id: query.zendesk_user_id };
    }
    // Check if summary already exists
    const ticketData = await this.zendeskTicketModel.findOne(targetField);
    return ticketData.summary;
  }

  async getCommentsForTicket(
    ticketId: number[],
    query: FindCommentsSummaryQueryDto,
  ) {
    const comments = await this.zendeskCommentModel
      .find({
        ticket_id: { $in: ticketId },
        ...(query.publicCommentsOnly?.toString() === 'true'
          ? { public: JSON.parse(query.publicCommentsOnly as any) }
          : {}),
      })
      .sort({ created_at: -1 })
      .select('_id id ticket_id body created_at');
    return comments;
  }
  async getTicketsByReservationId(reservationIds: number[]) {
    const comments = await this.zendeskTicketModel
      .find({
        reservation_id: { $in: reservationIds },
      })
      .sort({ created_at: -1 });
    return comments;
  }

  getCommentsWithinLimit(tickets, tokenCount) {
    const openAiTokenCount = tokenCount * 4.2; // Approximation for characters per token
    let totalTokens = 0;
    const result = [];

    let currentCommentIndex = 0;
    let hasMoreComments = true;

    for (const ticket of tickets) {
      result.push({
        ...ticket,
        comments: [],
      });
    }

    while (hasMoreComments && totalTokens < openAiTokenCount) {
      hasMoreComments = false;

      for (let i = 0; i < tickets.length; i++) {
        const comment = tickets[i].comments?.[currentCommentIndex];

        if (comment?.body) {
          hasMoreComments = true;
          if (totalTokens + comment.body.length <= openAiTokenCount) {
            result[i].comments.push({ ...comment });
            totalTokens += comment.body.length;
          }
        }
      }

      currentCommentIndex++;
    }

    return result;
  }
  mapCommentsToTickets(tickets, comments) {
    const commentsMap = comments.reduce((acc, comment) => {
      if (!acc[comment.ticket_id]) {
        acc[comment.ticket_id] = [];
      }
      acc[comment.ticket_id].push(comment);
      return acc;
    }, {});

    return tickets.map((ticket) => ({
      ...ticket,
      comments: commentsMap[ticket.id] || [],
    }));
  }

  selectMessagesWithinLimit(messages, charLimit) {
    const selectedMessages = [];
    let totalChars = 0;

    for (const message of messages) {
      const messageText = JSON.stringify(message); // Convert to string for accurate size count
      const messageLength = messageText.length;

      if (totalChars + messageLength > charLimit) {
        break; // Stop before exceeding limit
      }

      selectedMessages.push(message);
      totalChars += messageLength;
    }

    return selectedMessages;
  }

  getCommentQuery(defaultField: any, query: FindCommentsSummaryQueryDto) {
    const includeComments =
      query.returnFields &&
      !query.returnFields.includes(ReturnFields.commentsInfo)
        ? false
        : true;

    const commentQuery = {
      $lookup: {
        from: 'zendeskcomments',
        localField: 'id',
        foreignField: 'ticket_id',
        as: 'comments',
        pipeline: [
          ...(query.publicCommentsOnly?.toString() === 'true'
            ? [
                {
                  $match: {
                    public: JSON.parse(query.publicCommentsOnly as any),
                  },
                },
              ]
            : []),
          // Add date filtering if startDate or endDate is provided
          ...(query.startDate || query.endDate
            ? [
                {
                  $match: {
                    created_at: {
                      ...(query.startDate && {
                        $gte: new Date(query.startDate),
                      }),
                      ...(query.endDate && {
                        $lte: new Date(query.endDate),
                      }),
                    },
                  },
                },
              ]
            : []),
          {
            $lookup: {
              from: 'zendeskusers',
              localField: 'author_id',
              foreignField: '_id',
              as: 'author',
            },
          },
          {
            $unwind: {
              path: '$author',
              preserveNullAndEmptyArrays: true, // Keep null values if author doesn't exist
            },
          },
          {
            $project: {
              _id: 0, // Exclude the _id field
              id: 1,
              ticket_id: 1,
              created_at: 1,
              body: 1,
              author: '$author.name',
              status: 1,
              sender_role: {
                $cond: {
                  if: { $eq: ['$author.role', 'end-user'] },
                  then: 'guest',
                  else: 'host',
                },
              },
              zendesk_user_id: '$author.id',
            },
          },
        ],
      },
    };
    const commentQuerySort = {
      $sort: {
        'comments.created_at': -1,
      },
    };

    if (includeComments) {
      return [
        ...(defaultField ? [defaultField] : []),
        commentQuery,
        commentQuerySort,
      ];
    } else {
      return defaultField ? [defaultField] : [];
    }
  }

  async getLogsByReservationId(reservations: number[]) {
    const logQuery =
      "SELECT * FROM logs WHERE \`key\` IN (?) AND key_type = 'reservation';";
    const reservationLogs = await this.dataSource.query(logQuery, [
      reservations,
    ]);
    console.log('Full Logs Length: ', JSON.stringify(reservationLogs).length);

    return reservationLogs;
  }

  async getFeedbackByReservationId(reservation) {
    const feedbackQuery = `
        SELECT
          COALESCE(f.reservation_id, r.reservation_id, sr.reservation_id) AS reservation_id,
          f.overall_stay,
          f.checkin          AS feedback_checkin,
          f.mattress,
          f.cleanliness      AS feedback_cleanliness,
          f.additional_thoughts,
          f.additional_thoughts_sentiment,
          r.body,
          r.title,
          r.overall,
          r.communication,
          r.roomCleanliness,
          r.value,
          r.location,
          r.facilities,
          r.checkin          AS review_checkin,
          r.accuracy,
          r.createdDateTime,
          r.LastUpdatedDateTime
        FROM
          (SELECT ? AS reservation_id) AS sr
        LEFT JOIN feedback f
          ON sr.reservation_id = f.reservation_id
        LEFT JOIN reviews r
          ON sr.reservation_id = r.reservation_id
      `;
    const feedbacks = await this.dataSource.query(feedbackQuery, [reservation]);
    return feedbacks;
  }

  cleanArray(arr) {
    return arr.map((obj) => {
      const cleanedObj = {};
      Object.entries(obj).forEach(([key, value]) => {
        if (value !== null && value !== '') {
          cleanedObj[key] = value;
        }
      });
      return cleanedObj;
    });
  }

  async getReservervationInfoByReservationId(reservations: number[]) {
    const reservationInfoQuery = `
      SELECT
        apartment_attributes.multiunit_id,
        apartment_attributes.unit_number,
        apartment_attributes.internal_name,
        apartment_attributes.access_code,
        apartment_attributes.building_wifi,
        apartment_attributes.building_wifi_passwd,
        apartment_attributes.apt_wifi,
        apartment_attributes.apt_wifi_passwd,
        apartment_attributes.building_number,
        apartment_attributes.parking_spot_number,
        apartment_attributes.elementor_apt_link_id,
        apartment_attributes.trash_room_instructions,
        apartment_attributes.elevator_instructions,
        apartment_attributes.fortress,
        apartment_attributes.parking_instructions,
        apartment_attributes.parking_garage_level,
        apartment_attributes.parcel_pending_min_stay,
        apartment_attributes.parking_instructions_level,
        apartment_attributes.parcel_pending_package_room,
        apartment_attributes.parcel_pending_apt_exception,
        apartment_attributes.parcel_pending_apt_exception_reason,
        apartment_attributes.apartment_attributes_apt_ready,
        apartment_attributes.current_occupant,
        apartment_attributes.apt_launch_date,
        apartment_attributes.show_admin_portal,
        apartment_attributes.building_access_code,
        apartment_attributes.guest_portal_page,
        apartment_attributes.same_day_guest_portal_page,
        apartment_attributes.building,
        apartment_attributes.breezeway_property_id,
        apartment_attributes.access_buzzer_mode,
        apartment_attributes.hyatus_unit_phone,
        apartment_attributes.access_buzzer_time,
        apartment_attributes.address,
        apartment_attributes.apt_facts,
        apartment_attributes.ru_prop_id,
        apartment_attributes.id,
        apartment_attributes.unit_id,
        apartment_attributes.apt_end_date,
        apartment_attributes.last_modified,
        apartment_attributes.floor_number,
        apartment_attributes.apartment_notes,
        apartment_attributes.mailbox_number,
        multiunit_attributes.number_of_available_units,
        multiunit_attributes.unblock_future_months_start,
        multiunit_attributes.auto_open_future_dates,
        multiunit_attributes.ru_location_id,
        multiunit_attributes.default_min_stay,
        multiunit_attributes.property_type,
        multiunit_attributes.city,
        multiunit_attributes.city_weight,
        multiunit_attributes.cleaning_request_form,
        multiunit_attributes.bedrooms,
        multiunit_attributes.bathrooms,
        multiunit_attributes.beds,
        multiunit_attributes.multi_show_admin_portal,
        multiunit_attributes.internal_cleaning_cost,
        multiunit_attributes.listed_cleaning_cost,
        multiunit_attributes.listing_name,
        multiunit_attributes.owner_email_id,
        multiunit_attributes.checkin_time,
        multiunit_attributes.checkout_time,
        multiunit_attributes.address,
        multiunit_attributes.multi_building,
        multiunit_attributes.nickname,
        multiunit_attributes.typeform_checkin_id,
        multiunit_attributes.typeform_checkout_id,
        multiunit_attributes.airbnb_listing_link,
        multiunit_attributes.door_bot_access_type,
        multiunit_attributes.timezone,
        multiunit_attributes.same_day_portal_welcome,
        multiunit_attributes.pre_stay_portal_welcome,
        multiunit_attributes.mid_stay_portal_welcome,
        multiunit_attributes.ah_listing_id,
        multiunit_attributes.multiunit_facts,
        multiunit_attributes.uses_key_cafe,
        multiunit_attributes.dynamic_min_stay_regulation,
        multiunit_attributes.longitude,
        multiunit_attributes.latitude,
        multiunit_attributes.images,
        multiunit_attributes.last_sync_at,
        multiunit_attributes.max_guests,
        multiunit_attributes.amenities,
        multiunit_attributes.parking_type,
        multiunit_attributes.vrbo_site_id,
        multiunit_attributes.additional_guest_base,
        buildings.building_id,
        buildings.building_name,
        buildings.property_type,
        buildings.city,
        buildings.google_maps_url,
        buildings.building_address,
        buildings.nickname,
        buildings.booking_com_hotel_id,
        buildings.expedia_hotel_id,
        buildings.door_bot_access_type,
        buildings.uses_key_cafe,
        buildings.longitude,
        buildings.latitude,
        buildings.last_sync_at,
        buildings.amenities,
        buildings.parking_type,
        buildings.expedia_vip_gift,
        buildings.building_notes,
        buildings.building_show_admin_portal,
        buildings.google_maps_listing_name,
        reservations.*,
        perm_res.*,
        users.*,
        (
          SELECT JSON_ARRAYAGG(
            JSON_OBJECT(
              'id', ag.id,
              'name', ag.name,
              'sur_name', ag.sur_name,
              'email', ag.email,
              'phone', ag.phone,
              'is_primary_guest', ag.is_primary_guest
            )
          )
          FROM additional_guests ag
          WHERE ag.reservation_id = reservations.reservation_id
        ) AS additional_guests
      FROM
        reservations
      LEFT JOIN
        perm_res ON reservations.reservation_id = perm_res.reservation_id
      LEFT JOIN
        apartment_attributes ON reservations.property_id = apartment_attributes.internal_name
      LEFT JOIN
        multiunit_attributes ON apartment_attributes.multiunit_id = multiunit_attributes.multiunit_id
      LEFT JOIN
        buildings ON apartment_attributes.building = buildings.building_name
      LEFT JOIN
        users ON reservations.user_id = users.user_id
      WHERE
        reservations.reservation_id IN (?);
    `;
    const reservationInfo = await this.dataSource.query(reservationInfoQuery, [
      reservations,
    ]);
    return reservationInfo;
  }

  getLogsWithinLimit(logs, tokenCount) {
    const maxCharacter = tokenCount * 4.2; // Approximation for characters per token
    let totalCharacters = 0;
    const truncatedLogs = [];

    for (const log of logs) {
      const logString = JSON.stringify(log); // Convert the log entry to a string
      const logLength = logString.length;

      // Check if adding this log would exceed the character limit
      if (totalCharacters + logLength > maxCharacter) {
        break;
      }

      totalCharacters += logLength;
      truncatedLogs.push(log); // Add the log if it fits
    }

    return truncatedLogs;
  }

  async getSystemPrompt(
    query: FindCommentsSummaryQueryDto,
    formattedData: string,
  ) {
    if (query.aiPromptType == AiPromptType.Attribute) {
      return [
        {
          role: 'user',
          content: `Extract the information from the following text ${formattedData}
          1. The customer is requesting a checkin time before their official checkin time of {reservation['checkin_time']} or if they request a checkout time that is after their official checkout time of {reservation['checkout_time']}.
          ${
            query.textformat == 'TEXT'
              ? `Please return the output in a plain-text readable text using these fields:
            reservation_info,
            guest_info,
            cancellation_info,
            payment_info,
            customer_message,
            channel_info,
            key_flags,
            price_info,
            late_checkout,
            early_checkin,
            guest_had_issue,
            has_pet,
            additional_parking_space,
            floor_preference,
            cleaning_complaint,
            `
              : query.textformat == 'HTML'
                ? `- Return ONLY ${query.textformat} using these fields:
              reservation_info,
              guest_info,
              cancellation_info,
              payment_info,
              customer_message,
              channel_info,
              key_flags,
              price_info,
              late_checkout,
              early_checkin,
              guest_had_issue,
              has_pet,
              additional_parking_space,
              floor_preference,
              cleaning_complaint,
              `
                : `
              Particularly if there is no customer message set the value to False.
              Customer message is defined as text where the customer is speaking directly to customer support with a note or a request.
              For key flags, only add a key flag if at least one of the following is true:
              Leave key_flags False if there are no key flags to fill.
              if there is no information for a specified key set the value to blank.
              - Return ONLY JSON that matches this schema:
               {
                "reservation_info": string,
                "guest_info": string,
                "cancellation_info": string,
                "payment_info": string,
                "customer_message": string | boolean,
                "channel_info": string,
                "key_flags": string | boolean,
                "price_info": string,
                "late_checkout": boolean,
                "early_checkin": boolean,
                "guest_had_issue": boolean,
                "has_pet": boolean,
                "additional_parking_space": boolean,
                "floor_preference": "high" | "low" | null,
                "cleaning_complaint": boolean,
              }
              `
          }
         
      `,
        },
      ];
    } else if (query.aiPromptType == AiPromptType.ShortSummary) {
      const ticketSummaryInfo = await getChatInstructions('Short_Summary');
      const parsedSummary: SummaryInfoType = JSON.parse(
        ticketSummaryInfo?.[0]?.description?.code,
      );
      const summaryGuide = parsedSummary;

      return [
        {
          role: 'system',
          content: `${summaryGuide.summaryHeader}
            ${
              query.returnFields &&
              !query.returnFields.includes(ReturnFields.commentsInfo)
                ? ''
                : summaryGuide.commenets
            }
            ${
              query.returnFields &&
              !query.returnFields.includes(ReturnFields.feedbackWithReview)
                ? ''
                : summaryGuide.feedbackInfo
            }
            ${
              query.returnFields &&
              !query.returnFields.includes(ReturnFields.reservationInfo)
                ? ''
                : summaryGuide.reservationInfo
            }

            ${
              query.returnFields &&
              !query.returnFields.includes(ReturnFields.logsInfo)
                ? ''
                : summaryGuide.logsInfo
            }
            ${summaryGuide.summaryFooter}
            `,
        },
        {
          role: 'user',
          content: `${formattedData}`,
        },
      ];
    } else {
      const ticketSummaryInfo = await getChatInstructions();
      const parsedSummary: SummaryInfoType = JSON.parse(
        ticketSummaryInfo?.[0]?.description?.code,
      );
      const summaryGuide = parsedSummary;

      return [
        {
          role: 'system',
          content: `${summaryGuide.summaryHeader}
            ${
              query.returnFields &&
              !query.returnFields.includes(ReturnFields.commentsInfo)
                ? ''
                : summaryGuide.commenets
            }
            ${
              query.returnFields &&
              !query.returnFields.includes(ReturnFields.feedbackWithReview)
                ? ''
                : summaryGuide.feedbackInfo
            }
            ${
              query.returnFields &&
              !query.returnFields.includes(ReturnFields.reservationInfo)
                ? ''
                : summaryGuide.reservationInfo
            }

            ${
              query.returnFields &&
              !query.returnFields.includes(ReturnFields.logsInfo)
                ? ''
                : summaryGuide.logsInfo
            }
            ${summaryGuide.summaryFooter}
            `,
        },
        {
          role: 'user',
          content: `${formattedData}`,
        },
      ];
    }
  }

  async getCustomPromptQuestion(
    query: FindCommentsSummaryQueryDto,
    data: {
      tickets: any[];
      reservationInfos: any[];
    },
    uniqueLogs: any[] = [],
    feedbacks: any[] = [],
  ) {
    const shouldSearchComments = query.returnFields?.includes(
      ReturnFields.commentsInfo,
    );
    const shouldSearchLogs = query.returnFields?.includes(
      ReturnFields.logsInfo,
    );
    const shouldIncludeTickets = query.returnFields?.includes(
      ReturnFields.ticketsInfo,
    );
    const shouldSearchReservations = query.returnFields?.includes(
      ReturnFields.reservationInfo,
    );

    const shouldSearchFeedback = query.returnFields?.includes(
      ReturnFields.feedbackWithReview,
    );

    const allTickets = [];
    const allLogs = [];
    const allReservations = [];
    const allComments = [];
    const allFeedbacks = [];
    const userIds = new Map();
    let allUsers = [];

    if (
      query.customPrompt &&
      query.customPromptFieldType == CustomPromptFieldType.Static
    ) {
      data.tickets?.map((e) => {
        if (shouldSearchComments) {
          e.comments?.map((c) => {
            allComments.push(c);
          });
        }
        delete e.comments;
        delete e.logs;
        allTickets.push(e);
      });
      if (shouldSearchReservations) {
        data.reservationInfos.map((e) => {
          allReservations.push(e);
        });
      }
      if (shouldSearchLogs) {
        uniqueLogs.map((log) => {
          allLogs.push(log);
        });
      }
      if (shouldSearchFeedback) {
        feedbacks.map((feedback) => {
          allFeedbacks.push(feedback);
        });
      }
    } else {
      const response = await client.chat.completions.create({
        messages: [
          {
            role: 'user',
            content: query.customPrompt,
          },
          {
            role: 'system',
            content: `
            You are a helpful assistant that maps natural language queries about guests into a specific JSON structure.
            If you dont know what the prompt means and its just one work assume it as name 
            Only respond with valid JSON matching this exact structure:
            {
              "is_guest": boolean,
              "guest_time_period": "past" | "present" | "future",
              "first_name": string,
              "sur_name": string, 
              "reservation_id": string,
              "phone": string,
              "email": string,
              "channel_name": string,
              "checkin_date": string,
              "checkout_date": string
            }
            Use empty strings for unknown values. Channel names should be one of: Airbnb, Expedia, Hyatus.co, Booking.com, Vrbo, TripAdvisor, HomeToGo, Google.
            If channel is unknown, use empty string.
            `,
          },
        ],
        ...modelSettings,
      });

      // Parse the response to ensure it's valid JSON
      const mapped = JSON.parse(
        response.choices[0].message.content.replace(/```json|```/g, ''),
      );

      // Validate the structure matches our expected format
      const requiredFields = [
        'is_guest',
        'guest_time_period',
        'first_name',
        'sur_name',
        'reservation_id',
        'phone',
        'email',
        'channel_name',
        'checkin_date',
        'checkout_date',
      ];

      for (const field of requiredFields) {
        if (!(field in mapped)) {
          throw new Error(`Missing required field: ${field}`);
        }
      }
      console.log(mapped);

      // Get the current date in SQL format (YYYY-MM-DD)
      const currentDate = new Date().toISOString().split('T')[0];

      let baseQuery = `
      SELECT 
        apartment_attributes.internal_name,
        apartment_attributes.unit_number,
        apartment_attributes.parking_spot_number,
        apartment_attributes.apt_wifi,
        apartment_attributes.apt_wifi_passwd,
        apartment_attributes.building_wifi,
        apartment_attributes.building_wifi_passwd,
        apartment_attributes.access_code,
        apartment_attributes.parcel_pending_apt_exception,
        apartment_attributes.building,
        multiunit_attributes.city,
        multiunit_attributes.property_type,
        multiunit_attributes.listing_name,
        multiunit_attributes.multiunit_id,
        multiunit_attributes.checkin_time,
        multiunit_attributes.checkout_time,
        multiunit_attributes.nickname,
        multiunit_attributes.timezone,
        buildings.building_name,
        buildings.*,
        reservations.*,
        perm_res.*,
        users.*
      FROM 
        reservations
      LEFT JOIN
        perm_res ON reservations.reservation_id = perm_res.reservation_id
      LEFT JOIN
        apartment_attributes ON reservations.property_id = apartment_attributes.internal_name
      LEFT JOIN
        multiunit_attributes ON apartment_attributes.multiunit_id = multiunit_attributes.multiunit_id
      LEFT JOIN
        buildings ON buildings.building_name = multiunit_attributes.multi_building
      LEFT JOIN
        users ON reservations.user_id = users.user_id
      WHERE 
        1=1`;

      // Add conditions for non-blank fields
      if (mapped.first_name) {
        baseQuery += ` AND name = '${mapped.first_name}'`;
      }
      if (mapped.sur_name) {
        baseQuery += ` AND sur_name = '${mapped.sur_name}'`;
      }
      if (mapped.reservation_id) {
        baseQuery += ` AND reservation_id = '${mapped.reservation_id}'`;
      }
      if (mapped.phone) {
        baseQuery += ` AND phone = '${mapped.phone}'`;
      }
      if (mapped.email) {
        baseQuery += ` AND email = '${mapped.email}'`;
      }
      if (mapped.channel_name) {
        baseQuery += ` AND channel_name = '${mapped.channel_name}'`;
      }

      // Handle guest_time_period logic
      if (mapped.guest_time_period === 'past') {
        baseQuery += ` AND date_to < '${currentDate}'`;
      } else if (mapped.guest_time_period === 'future') {
        baseQuery += ` AND date_from > '${currentDate}'`;
      } else if (mapped.guest_time_period === 'present') {
        baseQuery += ` AND date_from <= '${currentDate}' AND date_to >= '${currentDate}'`;
      }
      const reservations = (await this.dataSource.query(baseQuery)) || [];

      if (!reservations || reservations.length === 0) {
        return {
          message: 'No reservations found for the given criteria.',
          dataFormat: mapped,
        };
      }
      reservations.forEach((e) => {
        if (!userIds.has(e.user_id)) {
          userIds.set(e.user_id, []);
        }
        userIds.get(e.user_id).push(e);
      });

      const uniqueUserIds = Array.from(userIds.keys());
      allUsers = await this.getUserInfoByIds(uniqueUserIds);

      if (allUsers.length > 1) {
        return {
          userCount: allUsers.length,
          mappedData: mapped,
          users: allUsers.map((user) => ({
            ...user,
            reservations:
              userIds.get(user.id).map((e) => {
                return {
                  name: e.name,
                  sur_name: e.sur_name,
                  date_from: e.date_from,
                  date_to: e.date_to,
                  city: e.city,
                  building: e.building,
                  internal_name: e.internal_name,
                };
              }) || [],
          })),
        };
      }

      const logs =
        (await this.getLogsByReservationId(
          reservations.map((e) => Number(e.reservation_id)),
        )) || [];
      const tickets = await this.getTicketsByReservationId(
        reservations.map((e) => Number(e.reservation_id)),
      );
      const comments = await this.getCommentsForTicket(
        tickets.map((e) => Number(e.id)),
        query,
      );
      const feedbacks = await Promise.all(
        reservations.map(
          async (reservation) =>
            await this.getFeedbackByReservationId(reservation.reservation_id),
        ),
      );

      allReservations.push(...reservations);
      allLogs.push(...logs);
      allTickets.push(...tickets);
      allComments.push(...comments);
      allFeedbacks.push(...feedbacks);
    }

    if (query.returnDataOnly && query.returnDataOnly?.toString() == 'true') {
      return {
        userFound: allUsers.length,
        users: allUsers,
        ...(shouldSearchLogs && {
          logs: allLogs,
        }),
        ...(shouldSearchReservations && {
          reservations: allReservations,
        }),
        ...(shouldIncludeTickets && {
          tickets: allTickets,
        }),
        ...(shouldSearchComments && {
          comments: allComments,
        }),
        ...(shouldSearchFeedback && {
          feedbacks: allFeedbacks,
        }),
      };
    }

    const ticketssAiSearchResults = [];
    const logsAiSearchResults = [];
    const reservationsAiSearchResults = [];
    const commmentsAiSearchResults = [];
    const feedbacksAiSearchResults = [];

    // Check if exceeding token limits
    // If exceeding token limits then do vector search else pass the data to the model
    const totalTokens = this.countTokens([
      ...(shouldIncludeTickets ? [JSON.stringify(allTickets)] : []),
      ...(shouldSearchLogs ? [JSON.stringify(allLogs)] : []),
      ...(shouldSearchReservations ? [JSON.stringify(allReservations)] : []),
      ...(shouldSearchComments ? [JSON.stringify(allComments)] : []),
      ...(shouldSearchFeedback ? [JSON.stringify(allFeedbacks)] : []),
    ]);

    if (totalTokens < 90000) {
      if (shouldIncludeTickets) {
        ticketssAiSearchResults.push(allTickets.map((e) => JSON.stringify(e)));
      }
      if (shouldSearchLogs) {
        logsAiSearchResults.push(allLogs.map((e) => JSON.stringify(e)));
      }
      if (shouldSearchReservations) {
        reservationsAiSearchResults.push(
          allReservations.map((e) => JSON.stringify(e)),
        );
      }
      if (shouldSearchComments) {
        commmentsAiSearchResults.push(
          allComments.map((e) => JSON.stringify(e)),
        );
      }
      if (shouldSearchFeedback) {
        feedbacksAiSearchResults.push(
          allFeedbacks.map((e) => JSON.stringify(e)),
        );
      }
    } else {
      // Perform AI search on different entities
      if (shouldSearchLogs) {
        await this.performAISearch(
          allLogs,
          'logs',
          (e) => JSON.stringify(e),
          (e) => e?.id?.toString(),
          embeddings,
          query.customPrompt,
          logsAiSearchResults,
        );
      }

      if (shouldSearchReservations) {
        await this.performAISearch(
          allReservations,
          'reservations',
          (e) => JSON.stringify(e),
          (e) => e?.reservation_id?.toString(),
          embeddings,
          query.customPrompt,
          reservationsAiSearchResults,
        );
      }

      if (shouldSearchComments) {
        await this.performAISearch(
          allComments.map((e) => {
            return {
              ...e,
              body: e.body.slice(0, 30000),
            };
          }),
          'comments',
          (e) => e.body,
          (e) => e?.id?.toString(),
          embeddings,
          query.customPrompt,
          commmentsAiSearchResults,
        );
      }

      if (shouldIncludeTickets) {
        await this.performAISearch(
          allTickets,
          'tickets',
          (e) => JSON.stringify(e),
          (e) => e?.id?.toString(),
          embeddings,
          query.customPrompt,
          ticketssAiSearchResults,
        );
      }

      if (shouldSearchFeedback) {
        await this.performAISearch(
          allFeedbacks,
          'feedbacks',
          (e) => JSON.stringify(e),
          (e) => e?.toString(),
          embeddings,
          query.customPrompt,
          feedbacksAiSearchResults,
        );
      }
    }

    const promptAnswer = `
    You are a helpful QA system that can answer questions about the following context:
    Tickets: ${ticketssAiSearchResults.map((r) => r.join('\n')).join('\n')}
    Logs: ${logsAiSearchResults.map((r) => r.join('\n')).join('\n')}
    Reservations: ${reservationsAiSearchResults
      .map((r) => r.join('\n'))
      .join('\n')}
    Comments: ${commmentsAiSearchResults.map((r) => r.join('\n')).join('\n')}
    Feedbacks: ${feedbacksAiSearchResults.map((r) => r.join('\n')).join('\n')}
    `;

    const response = await client.chat.completions.create({
      messages: [
        {
          role: 'user',
          content: query.customPrompt,
        },
        {
          role: 'system',
          content: promptAnswer,
        },
      ],
      ...modelSettings,
    });
    console.log('Prompt Size', JSON.stringify(promptAnswer).length);

    const answer = response.choices[0].message.content;
    return answer;
  }

  countTokens(text: string[]): number {
    const totalCharacters = text.reduce((total, t) => total + t.length, 0);
    return totalCharacters / 3.36;
  }

  async performAISearch(
    entities,
    entityName,
    keyText,
    keyMetadata,
    embeddings,
    queryPrompt,
    resultsArray,
  ) {
    if (!entities || entities.length === 0) return;
    const searchRadius = 20;

    const texts = entities.map((e) => keyText(e));
    const metadata = entities.map((e) => keyMetadata(e));
    const vectorStore = await FaissStore.fromTexts(texts, metadata, embeddings);
    const searchResults = await vectorStore.similaritySearch(
      queryPrompt,
      searchRadius,
    );
    resultsArray.push(searchResults.map((e) => e.pageContent));
  }

  async getUserInfoByIds(userIds: number[]) {
    const mappedUserinfos = new Map();
    const allUserInfos = await this.zendeskTicketModel.find({
      hyatus_user_id: { $in: userIds },
    });
    allUserInfos.forEach((e) => {
      mappedUserinfos.set(e.hyatus_user_id, {
        requester_phone: e.requester_phone,
        requester_email: e.requester_email,
        id: e.hyatus_user_id,
      });
    });
    // Get values in array from map
    return Array.from(mappedUserinfos.values());
  }

  /**
   * Generate a concise ticket subject based on public comments using AI
   * @param ticketId - The ticket ID to generate subject for
   * @returns Generated subject line (max 150 characters)
   */
  async generateTicketSubject(ticketId: number): Promise<string> {
    try {
      // Lookup author information for context
      // Sort by most recent first to prioritize latest conversation context
      const commentsWithAuthors = await this.zendeskCommentModel.aggregate([
        {
          $match: {
            ticket_id: ticketId,
          },
        },
        {
          $sort: { created_at: -1 }, // Most recent first
        },
        {
          $limit: 20, // Get up to 20 comments, we'll trim based on char limit
        },
        {
          $lookup: {
            from: 'zendeskusers',
            localField: 'author_id',
            foreignField: '_id',
            as: 'author',
          },
        },
        {
          $unwind: {
            path: '$author',
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $project: {
            body: 1,
            created_at: 1,
            public: 1,
            author_role: '$author.role',
          },
        },
      ]);

      if (!commentsWithAuthors || commentsWithAuthors.length === 0) {
        return null;
      }

      // Character limit for GPT-4o context (128k token limit = ~512,000 chars)
      // Reserve space for system prompt and response, use 100k chars for comments
      const maxCommentChars = 100000;
      let totalChars = 0;
      const selectedComments = [];

      // Select comments within character limit, prioritizing recent ones
      for (const comment of commentsWithAuthors) {
        const role = comment.author_role === 'end-user' ? 'Guest' : 'Agent';
        const visibility = comment.public ? 'Public' : 'Private';
        // Format with role, visibility, and truncate if needed
        const formattedComment = `[${role}] [${visibility}]: ${comment.body}`;
        const commentLength = formattedComment.length;

        // Stop if adding this comment would exceed limit
        if (totalChars + commentLength > maxCommentChars) {
          // Try to add a truncated version if we have space
          const remainingSpace = maxCommentChars - totalChars;
          if (remainingSpace > 100) {
            // Only add if we can fit at least 100 chars
            selectedComments.push(
              `[${role}] [${visibility}]: ${comment.body.slice(0, remainingSpace - 40)}...`,
            );
          }
          break;
        }

        selectedComments.push(formattedComment);
        totalChars += commentLength + 2; // +2 for newlines
      }

      // Reverse to show oldest to newest in the prompt (more natural reading order)
      const formattedComments = selectedComments
        .reverse()
        .map((c, idx) => `${idx + 1}. ${c}`)
        .join('\n\n');

      // Load system prompt from ai_instructions table if available
      const dbInstruction =
        (await this.getTicketSubjectInstruction()) ||
        DEFAULT_TICKET_SUBJECT_PROMPT;

      // Generate subject using AI
      const response = await client.chat.completions.create({
        messages: [
          {
            role: 'system',
            content: dbInstruction,
          },
          {
            role: 'user',
            content: `Based on these ticket comments, generate a concise subject line:\n\n${formattedComments}`,
          },
        ],
        model: 'gpt-4o',
        temperature: 0.3,
        max_tokens: 50,
      });

      const generatedSubject = response.choices[0].message.content.trim();

      // Ensure it's not too long (Zendesk has a 255 char limit, but we want shorter)
      return generatedSubject.length > 150
        ? generatedSubject.slice(0, 147) + '...'
        : generatedSubject;
    } catch (error) {
      console.error('Error generating ticket subject:', error);
      return null;
    }
  }
}

export type SummaryInfoType = {
  summaryHeader: string;
  commenets: string;
  feedbackInfo: string;
  reservationInfo: string;
  logsInfo: string;
  summaryFooter: string;
};
