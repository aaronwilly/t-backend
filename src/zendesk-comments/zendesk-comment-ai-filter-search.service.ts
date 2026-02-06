import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import OpenAI from 'openai';
import { keys } from 'src/configs/keys';
import {
  status_map,
  ZendeskTicket,
  ZendeskTicketDocument,
} from './schemas/zendesk-tickets.schema';
import { AISearchDto, QueryType } from './dto/ai-search.dto';
import {
  ZendeskComment,
  ZendeskCommentDocument,
} from './schemas/zendesk-comments.schema';

const client = new OpenAI({
  apiKey: keys.openAI.apiKey,
});

const modelSettings = {
  model: 'gpt-4o',
  temperature: 0.0,
};

@Injectable()
export class ZendeskCommentsAISearchService {
  constructor(
    @InjectModel(ZendeskTicket.name, 'zendesk')
    private zendeskTicketModel: Model<ZendeskTicketDocument>,
    @InjectModel(ZendeskComment.name, 'zendesk')
    private zendeskCommentModel: Model<ZendeskCommentDocument>,
  ) {}

  async aiFilteredSearch(apiQuery: AISearchDto) {
    let query = [];
    let limit = 5;
    let hyatusAssistant = '';
    let queryMaker = '';
    let queryResponse = [];
    if (!(apiQuery.queryType == QueryType.manual)) {
      const promptMaker = await client.chat.completions.create({
        model: 'gpt-4o',
        messages: [
          {
            role: 'system',
            content: `
            There are two openai calls under you.
            First one is to get data who is an expert mongodb query writer.
            And the second one an expert Hyatus Assistant is to answer whatever the users asks.
            Now you will split the question for two different calls.
            Return json data example:
            {
              queryMaker: "Return 30 latest zendesk comments/tickets/users/etc",
              hyatusAssistant: "Summarize the comments/tickets/users/etc",
            }
          `,
          },
          {
            role: 'user',
            content: apiQuery.prompt,
          },
        ],
        ...modelSettings,
      });
      const promptMakerResponseFormatted: any =
        promptMaker.choices[0].message.content.replace(/```json|```/g, '');
      const promptMakerData = new Function(
        'return ' + promptMakerResponseFormatted.replace(/(\r\n|\n|\r)/gm, ''),
      )();

      queryMaker = promptMakerData.queryMaker;
      hyatusAssistant = promptMakerData.hyatusAssistant || 5;

      const response = await client.chat.completions.create({
        messages: [
          {
            role: 'system',
            content: `
          You are an expert mongodb query writer. You have access to the zendesk database collection.
          Dont write unnecessary queries.
          Only return this part ### Your query here ### as object where 
          {
            query: yourquery,
            limit: if user mentions limit or default to 5
          }
          this.zendeskTicketModel
          .aggregate(
            ### Your query here ###
          )
          Please be careful check we are querying under zendeskTicketModel so if asked for comments, use this collections: 
          [
            "zendeskcomments",
            "zendeskcommentsaiassistants",
            "zendesktickets",
            "zendeskusers"
          ]
          use mongodb lookup if asked for comments and users
          instead of using $$NOW use gte and sort like this only use if prompt asks with time range:
          {
            $match: {
              'comments.created_at': {
                $gte: new Date(Date.now() - 30 * 60 * 60 * 1000)
              },
            },
          },
          {
            $sort: {
              'comments.created_at': -1,
            },
          },

          For ticket schema there is status here is map data what those status number means
          export const status_map = {
            new: 5,
            open: 4,
            'in-progress': 3,
            pending: 3,
            hold: 2,
            solved: 1,
            closed: 0,
          };
          Example: now if i say ticket status open means query for status 4
          ${
            apiQuery.commentsStartDate && apiQuery.commentsEndDate
              ? `
          ---- Highest priority information to be considered ----
          Information from api query:
          Comments Start Date: ${apiQuery.commentsStartDate}`
              : ''
          } 

          ---- My code for reference starts here ----
          const queryData = new Function(
              'return ' + responseFormatted.replace(/(\r\n|\n|\r)/gm, ''),
            )();

            const query = queryData.query;
            try {
              const queryResponse = await this.zendeskTicketModel
                .aggregate(query)
                .limit(responseFormatted.limit || 5);
              return queryResponse;
            } catch (error) {
              return error;
            }
          ---- My code ends here ----
          Few things to remember:
          If you are returning comments dont include: html_body, plain_body, via, metadata, attachments
          Since tickets have connection with all other collections, you can use the following collections:
          Schema for zendesk comments:
          class ZendeskComment {
            @Prop({ required: true, unique: true })
            id: number;

            @Prop({ required: true })
            ticket_id: number;

            @Prop({ required: true })
            type: string; // e.g. "Comment"

            @Prop({
              type: mongoose.Schema.Types.ObjectId,
              ref: 'ZendeskUser',
              required: false,
            })
            author_id: ZendeskUser | null;

            @Prop()
            body?: string;

            @Prop()
            html_body?: string;

            @Prop()
            plain_body?: string;

            @Prop({ required: true, default: true })
            public: boolean;

            @Prop({ type: [Object], default: [] })
            attachments: any[];

            @Prop({ required: true })
            audit_id: number;

            @Prop({
              type: {
                channel: { type: String },
                source: {
                  from: { type: Object, default: {} },
                  to: { type: Object, default: {} },
                  rel: { type: String, default: null },
                },
              },
              required: true,
            })
            via: {
              channel: string;
              source: {
                from: Record<string, any>;
                to: Record<string, any>;
                rel: string | null;
              };
            };

            @Prop({ required: true })
            created_at: Date;

            @Prop({
              type: {
                system: {
                  client: { type: String },
                  ip_address: { type: String },
                  location: { type: String },
                  latitude: { type: Number },
                  longitude: { type: Number },
                },
                custom: { type: Object, default: {} },
                notifications_suppressed_for: { type: [Number], default: [] },
              },
              required: true,
            })
            metadata: {
              system?: {
                client?: string;
                ip_address?: string;
                location?: string;
                latitude?: number;
                longitude?: number;
              };
              custom?: Record<string, any>;
              notifications_suppressed_for?: number[];
            };
          }

          Schema for zendesk tickets:
          class ZendeskTicket {
            @Prop({ required: true, unique: true })
            id: number;

            @Prop({
              type: mongoose.Schema.Types.ObjectId,
              ref: 'ZendeskUser',
              required: true,
            })
            requester_id: ZendeskUser;

            @Prop({
              required: false,
            })
            requester_phone?: string;

            @Prop({
              required: false,
            })
            requester_email?: string;

            @Prop({
              required: false,
            })
            requester_name?: string;

            @Prop({
              required: false,
            })
            requester_secondary_email?: string;

            @Prop({
              required: false,
            })
            hyatus_user_id?: number;

            @Prop({
              required: false,
            })
            reservation_id?: number;

            @Prop({
              required: false,
            })
            old_classification_reservation_id?: number;

            @Prop({
              required: false,
            })
            last_comment_at?: Date;

            @Prop({
              required: false,
            })
            summary_generated_datetime?: Date;

            @Prop({
              required: false,
            })
            summary?: string;

            @Prop({
              required: false,
            })
            status: number;
          }
          Schema for zendesk users:
          class ZendeskUser {
            @Prop({ required: true, unique: true })
            id: number;

            @Prop({ required: true })
            url: string;

            @Prop({ required: true })
            name: string;

            @Prop({ required: true })
            email: string;

            @Prop({ required: true })
            created_at: Date;

            @Prop({ required: true })
            updated_at: Date;

            @Prop()
            time_zone?: string;

            @Prop()
            iana_time_zone?: string;

            @Prop()
            phone?: string;

            @Prop()
            shared_phone_number?: string;
          }
          `,
          },
          {
            role: 'user',
            content: queryMaker,
          },
        ],
        ...modelSettings,
      });

      const responseFormatted: any =
        response.choices[0].message.content.replace(/```json|```/g, '');
      const queryData = new Function(
        'return ' + responseFormatted.replace(/(\r\n|\n|\r)/gm, ''),
      )();

      query = queryData.query;
      limit = queryData.limit || 5;

      queryResponse = await this.zendeskTicketModel
        .aggregate(query)
        .limit(limit);
    }
    if (apiQuery.queryType == QueryType.manual) {
      const startDate = apiQuery.commentsStartDate;
      const endDate = apiQuery.commentsEndDate;
      hyatusAssistant = apiQuery.prompt;
      query = [
        {
          $lookup: {
            from: 'zendeskcomments',
            localField: 'id',
            foreignField: 'ticket_id',
            as: 'comments',
          },
        },
        {
          $unwind: '$comments',
        },
        {
          $match: {
            ...(apiQuery.ticketStatus
              ? {
                  status: {
                    $gte: status_map[apiQuery.ticketStatus],
                  },
                }
              : {}),
            'comments.created_at': {
              ...(startDate
                ? {
                    $gte: new Date(startDate),
                  }
                : {}),
              ...(endDate
                ? {
                    $lte: new Date(endDate),
                  }
                : {}),
            },
          },
        },
        {
          $sort: {
            'comments.created_at': -1,
          },
        },
        {
          $project: {
            // 'comments.body': 1,
            // 'comments.author_id': 1,
            // 'comments.public': 1,
            // 'comments.audit_id': 1,
            // 'comments.created_at': 1,
            _id: 0,
            id: 1,
          },
        },
      ];
      const allTickets = await this.zendeskTicketModel
        .aggregate(query)
        .limit(50);

      const allComments = await this.zendeskCommentModel.aggregate([
        {
          $match: {
            ticket_id: {
              $in: allTickets.map((ticket) => ticket.id),
            },
          },
        },
        {
          $sort: {
            created_at: -1,
          },
        },
        {
          $project: {
            body: 1,
            author_id: 1,
            public: 1,
            audit_id: 1,
            created_at: 1,
            ticket_id: 1,
          },
        },
      ]);

      const groupByTicketId = allComments.reduce((acc, comment) => {
        if (!acc[comment.ticket_id]) {
          acc[comment.ticket_id] = [];
        }

        // Ensure a ticket doesn't have more than 30 comments
        if (acc[comment.ticket_id].length < 30) {
          acc[comment.ticket_id].push(comment);
        }

        return acc;
      }, {});
      queryResponse = groupByTicketId;
    }

    try {
      const queryMakerData = JSON.stringify(queryResponse);

      const hyatusAssistantResponse = await client.chat.completions.create({
        model: 'gpt-4o',
        messages: [
          {
            role: 'system',
            content: `
            You are an expert Hyatus Assistant. You have access to the zendesk database collection.
            Here are the datas: ${queryMakerData}
          `,
          },
          {
            role: 'user',
            content: hyatusAssistant,
          },
        ],
        ...modelSettings,
      });
      if (apiQuery?.returnDataOnly?.toString() === 'true') {
        return {
          promptMaker: {
            queryMaker,
            hyatusAssistant,
          },
          queryMaker: {
            query,
            limit,
          },
          datas: queryResponse || [],
          hyatusAssistant: hyatusAssistantResponse.choices[0].message.content,
        };
      }
      return hyatusAssistantResponse.choices[0].message.content;
    } catch (error) {
      throw new BadRequestException(error);
    }
  }
}
