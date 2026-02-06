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
import { openai } from '@ai-sdk/openai';
import { streamText, tool } from 'ai';
import { z } from 'zod';
import {
  FindCommentsAttributesQueryDto,
  FindCommentsSummaryQueryDto,
  ReturnFields,
} from './dto/find-comments.dto';

const client = new OpenAI({
  apiKey: keys.openAI.apiKey,
});

const modelSettings = {
  model: 'gpt-4o',
  temperature: 0.0,
};

@Injectable()
export class ZendeskCommentsAiService {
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

  async aiSummary(
    query: FindCommentsSummaryQueryDto,
    customUserField: { [key: string]: any } = null,
  ) {
    if (
      !query.reservation_id &&
      !query.hyatus_user_id &&
      !query.zendesk_user_id &&
      !query.returnDataOnly
    ) {
      throw new BadRequestException(
        'At least one of the following query parameters must be provided: reservation_id, hyatus_user_id, zendesk_user_id',
      );
    }
    const fullUserInfo = {
      tickets: [],
    };

    const mergeTicketWithComments = async (ticket: ZendeskTicket) => {
      const comments = await this.getCommentsForTicket([ticket.id]);

      // Fetch feedback and review data (only if reservation_id exists)
      let feedbackData = null;
      let logs = [];

      if (ticket.reservation_id) {
        const feedbackReviewQuery = `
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

        // Execute the query with the actual reservation_id
        const feedbackReviewResult = await this.dataSource.query(
          feedbackReviewQuery,
          [ticket.reservation_id],
        );

        /**
         * Includes a field if value is truthy and != 0, otherwise returns an empty object.
         */
        function includeField<T>(
          value: T,
          fieldName: string,
        ): Partial<Record<string, T>> {
          if (value && value !== 0) {
            return { [fieldName]: value };
          }
          return {};
        }

        // If we get data back, map it as needed
        if (feedbackReviewResult && feedbackReviewResult.length > 0) {
          const row = feedbackReviewResult[0];
          const review = {
            ...includeField(row.body, 'body'),
            ...includeField(row.title, 'title'),
            ...includeField(row.overall, 'overall'),
            ...includeField(row.communication, 'communication'),
            ...includeField(row.roomcleanliness, 'roomCleanliness'),
            ...includeField(row.value, 'value'),
            ...includeField(row.location, 'location'),
            ...includeField(row.facilities, 'facilities'),
            ...includeField(row.review_checkin, 'checkin'),
            ...includeField(row.accuracy, 'accuracy'),
            ...includeField(row.createddatetime, 'createdDateTime'),
            ...includeField(row.lastupdateddatetime, 'lastUpdatedDateTime'),
          };

          const feedback = {
            ...includeField(row.overall_stay, 'overall_stay'),
            ...includeField(row.feedback_checkin, 'checkin'),
            ...includeField(row.mattress, 'mattress'),
            ...includeField(row.feedback_cleanliness, 'cleanliness'),
            ...includeField(row.additional_thoughts, 'additional_thoughts'),
            ...includeField(
              row.additional_thoughts_sentiment,
              'additional_thoughts_sentiment',
            ),
          };
          feedbackData = {
            review,
            feedback,
          };
        }
        // Add logs with reservation_id if no data is found
        const reservationQuery =
          "SELECT * FROM logs WHERE \`key\` = ? AND key_type = 'reservation';";
        const reservationLogs = await this.dataSource.query(reservationQuery, [
          ticket.reservation_id,
        ]);
        logs = reservationLogs || [];
      }

      return {
        ticketInfo: ticket,
        ...(query.returnFields &&
        !query.returnFields.includes(ReturnFields.commentsInfo)
          ? {}
          : {
              comments: comments.map((e) => {
                return {
                  id: e.id,
                  ticket_id: e.ticket_id,
                  author_id: e.author_id,
                  body: e.body,
                  created_at: e.created_at,
                };
              }),
            }),
        ...(query.returnFields &&
        !query.returnFields.includes(ReturnFields.feedbackWithReview)
          ? {}
          : {
              ...(ticket.reservation_id && feedbackData
                ? { feedback_review: feedbackData }
                : {}),
            }),
        ...(query.returnFields &&
        !query.returnFields.includes(ReturnFields.logsInfo)
          ? {}
          : {
              ...(ticket.reservation_id && logs.length > 0 ? { logs } : {}),
            }),
      };
    };
    if (query.reservation_id) {
      const tickets = await this.zendeskTicketModel.find({
        reservation_id: query.reservation_id,
      });
      const mergedTicket = await Promise.all(
        tickets.map((ticket) => mergeTicketWithComments(ticket)),
      );
      fullUserInfo.tickets = mergedTicket;
    } else if (query.hyatus_user_id || query.returnDataOnly) {
      // Determine the query object based on 'customUserField' properties

      let tickets = [];
      // Fetch all matching tickets
      if (customUserField?.requester_name) {
        tickets = await this.zendeskTicketModel
          .aggregate([
            {
              $search: {
                index: 'zendesk-tickets',
                text: {
                  query: customUserField?.requester_name,
                  path: 'requester_name',
                },
              },
            },
          ])
          .limit(5);
      } else if (customUserField?.requester_phone) {
        const phone = customUserField?.requester_phone.trim();
        tickets = await this.zendeskTicketModel.find({
          requester_phone: phone.startsWith('+') ? phone : `+${phone}`,
        });
      } else {
        tickets = await this.zendeskTicketModel.find(
          customUserField || { hyatus_user_id: query.hyatus_user_id },
        );
      }
      const mergedTicket = await Promise.all(
        tickets.map((ticket) => mergeTicketWithComments(ticket)),
      );
      fullUserInfo.tickets = mergedTicket;
    } else if (query.zendesk_user_id) {
      const userId = await this.zendeskUserModel.findOne({
        id: { $in: query.zendesk_user_id },
      });
      const tickets = await this.zendeskTicketModel.find({
        requester_id: userId._id,
      });
      const mergedTicket = await Promise.all(
        tickets.map((ticket) => mergeTicketWithComments(ticket)),
      );
      fullUserInfo.tickets = mergedTicket;
    }

    // Add truncation logic if the comments exceed the limit
    // If the comments exceed the limit, truncate them
    // Truncate the comments with token limit of 40K
    // Total token budget: 70,000
    if (query.truncateData) {
      const totalTokenBudget = 70000;
      const commentTokenBudget =
        query.returnFields &&
        query.returnFields.includes(ReturnFields.commentsInfo)
          ? query.returnFields.includes(ReturnFields.logsInfo)
            ? 40000
            : totalTokenBudget
          : 0;

      // const logTokenBudget = totalTokenBudget - commentTokenBudget;

      if (
        query.returnFields &&
        query.returnFields.includes(ReturnFields.commentsInfo)
      ) {
        fullUserInfo.tickets = this.getCommentsWithinLimit(
          fullUserInfo.tickets,
          commentTokenBudget,
        );
      }
    }

    // Return data only if requested
    if (query.returnDataOnly && query.returnDataOnly?.toString() == 'true') {
      return fullUserInfo.tickets;
    }

    // Format fullUserInfo into a string for ChatGPT
    const formattedData = `Here is the related information:\n\nTickets:\n${fullUserInfo.tickets
      .map((ticket) => JSON.stringify(ticket))
      .join('\n')}\n\n`;
    // ${formattedData}
    const response = await client.chat.completions.create({
      messages: [
        {
          role: 'system',
          content: `You are a helpful conversation summarizer.
              Never introduce your responses only reply with the summary of the conversation.
              If any of the below specific details are missing from the conversation don't fill them out.
              Don't include none mentioned. If nothing is mentioned leave it out. Don't include numbers just respond in paragraph form.
              Structure the summary in this way:
              1) Reservation details

              2) Overall summary
              2a) Overall summary of any special requests.
              2b) Overall summary of any complaints.
              2c) Overall summary of any suggestions.

              3) The guest was overall |Happy|Neutral|Unhappy| with the service.
              4) The guest was |Happy|Neutral|Unhappy| with the accuracy of the listing.
              5) The guest was |Happy|Neutral|Unhappy| with the host.
              6) The guest was |Happy|Neutral|Unhappy| with the resolution time.
              7) The guest was |Happy|Neutral|Unhappy| with the cleanliness.
              8) The guest was |Happy|Neutral|Unhappy| with the location.
              9) The guest was |Happy|Neutral|Unhappy| with the amenities.
              10) The guest was |Happy|Neutral|Unhappy| with the check-in process.
              11) The guest was |Happy|Neutral|Unhappy| with the check-out process.
              12) The guest was |Happy|Neutral|Unhappy| with the value for money.
              13) The guest was |Happy|Neutral|Unhappy| with the overall experience.

              14) Reservation feedback and review details
              14a) Review details
              14b) Feedback details

              3) Summarize the logs data
              If the guest was unhappy about one of the above add Alarm emojis in the response around the unhappy attribute
              If the answer to one of the above is neutral or none mentioned leave it out.
              Don't number the responses just separate them with line breaks.`,
        },
        {
          role: 'user',
          content: `${formattedData}`,
        },
      ],
      ...modelSettings,
    });
    return {
      summary: response.choices[0].message.content,
    };
  }
  async aiAttributes(query: FindCommentsAttributesQueryDto) {
    if (
      !query.reservation_id &&
      !query.hyatus_user_id &&
      !query.zendesk_user_id
    ) {
      throw new BadRequestException(
        'At least one of the following query parameters must be provided: reservation_id, hyatus_user_id, zendesk_user_id',
      );
    }
    const fullUserInfo = {
      tickets: [],
    };

    const mergeTicketWithComments = async (ticket: ZendeskTicket) => {
      const comments = await this.getCommentsForTicket([ticket.id]);
      let logs = [];
      if (ticket.reservation_id) {
        // Add logs with reservation_id if no data is found
        const reservationQuery =
          "SELECT * FROM logs WHERE key_type = 'reservation' AND `key` = ?;";
        const reservationLogs = await this.dataSource.query(reservationQuery, [
          ticket.reservation_id,
        ]);
        logs = reservationLogs || [];
      }
      return {
        ticketInfo: ticket,
        comments: comments.map((e) => {
          return {
            id: e.id,
            ticket_id: e.ticket_id,
            author_id: e.author_id,
            body: e.body,
            created_at: e.created_at,
          };
        }),
        ...(ticket.reservation_id && logs.length > 0 ? { logs } : {}),
      };
    };
    if (query.reservation_id) {
      const tickets = await this.zendeskTicketModel.find({
        reservation_id: query.reservation_id,
      });
      const mergedTicket = await Promise.all(
        tickets.map((ticket) => mergeTicketWithComments(ticket)),
      );
      fullUserInfo.tickets = mergedTicket;
    } else if (query.hyatus_user_id) {
      const tickets = await this.zendeskTicketModel.find({
        hyatus_user_id: query.hyatus_user_id,
      });
      const mergedTicket = await Promise.all(
        tickets.map((ticket) => mergeTicketWithComments(ticket)),
      );
      fullUserInfo.tickets = mergedTicket;
    } else if (query.zendesk_user_id) {
      const userId = await this.zendeskUserModel.findOne({
        id: { $in: query.zendesk_user_id },
      });
      const tickets = await this.zendeskTicketModel.find({
        requester_id: userId._id,
      });
      const mergedTicket = await Promise.all(
        tickets.map((ticket) => mergeTicketWithComments(ticket)),
      );
      fullUserInfo.tickets = mergedTicket;
    }

    // Format fullUserInfo into a string for ChatGPT
    const formattedData = `Here is the related information:\n\nTickets:\n${fullUserInfo.tickets
      .map((ticket) => JSON.stringify(ticket))
      .join('\n')}\n\n`;
    // ${formattedData}

    const response = await client.chat.completions.create({
      messages: [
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
      ],
      ...modelSettings,
    });
    return response.choices[0].message.content;
  }

  async aiChatbot(body: { messages: [] }, res) {
    // const data = new StreamData();

    const result = streamText({
      model: openai('gpt-4o'),
      system:
        `You are a helpful assistant for Hyatus Stay.` +
        'Use the user tool for getting user information. ' +
        `if no relevant information is found in the tool calls, respond normal answer but at the end add "Write 'Help' to get help." ` +
        `if the user asks for help, respond
          - To get any information related to user these fields can be id, email, phone, name, by reservation id.
         if asked how many return array length of the unique ids also for similar question answer properly.` +
        `if the user asks for help, respond`,
      messages: body.messages,
      tools: {
        user: tool({
          description:
            'Get information from your knowledge base to answer questions.',
          parameters: z.object({
            userId: z.string().optional().describe('User ID'),
            userEmail: z.string().optional().describe('User Email'),
            userPhone: z.string().optional().describe('User Phone'),
            userName: z.string().optional().describe('User Name'),
            reservationId: z.string().optional().describe('Reservation ID'),
          }),
          execute: async (
            { userId, userEmail, userPhone, userName, reservationId },
            // { toolCallId },
          ) => {
            // data.appendMessageAnnotation({
            //   type: 'tool-status',
            //   toolCallId,
            //   status: 'in-progress',
            // });

            // Determine which parameter takes precedence
            const requestParams = userName
              ? { requester_name: userName }
              : reservationId
                ? { reservation_id: reservationId }
                : userEmail
                  ? { requester_email: userEmail }
                  : userId
                    ? { hyatus_user_id: Number(userId) }
                    : { requester_phone: userPhone };

            // Fetch user data
            const getUserData = await this.aiSummary({
              secret: keys.zendeskCommentSecret,
              hyatus_user_id: Number(userId),
              returnDataOnly: true,
              // @ts-expect-error - We're passing the customUserField as an object
              customUserField: requestParams,
            });

            return getUserData;
          },
        }),
      },
      // onFinish() {
      //   data.close();
      // },
      experimental_toolCallStreaming: true,
      experimental_continueSteps: true,
    });
    return result.pipeDataStreamToResponse(res, {
      // data,
    });
  }

  async getCommentsForTicket(ticketId: number[]) {
    const comments = await this.zendeskCommentModel
      .find({
        ticket_id: { $in: ticketId },
      })
      .sort({ created_at: -1 });
    return comments;
  }

  getCommentsWithinLimit(tickets, tokenCount) {
    const maxCharacter = tokenCount * 4.2;
    let totalCharacters = 0;
    let maxCommentIndex = 0; // Start from 0 to match array indexing

    while (totalCharacters < maxCharacter) {
      let currentIndexCharacters = 0; // Changed to let

      // Use for...of instead of for...in
      for (const ticket of tickets) {
        const comment = ticket.comments?.[maxCommentIndex]?.body;
        if (comment) {
          currentIndexCharacters += comment.length;
        }
      }

      // Check if adding the next round of comments would exceed the limit
      if (totalCharacters + currentIndexCharacters > maxCharacter) {
        break;
      }

      if (currentIndexCharacters === 0) {
        break;
      }

      totalCharacters += currentIndexCharacters;
      maxCommentIndex++;
    }

    return tickets.map((ticket) => ({
      ...ticket,
      comments: ticket.comments.slice(0, maxCommentIndex),
    }));
  }
}
