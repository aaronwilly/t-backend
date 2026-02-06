import { Injectable, NotFoundException } from '@nestjs/common';
import { AIResponseQueryDto } from './dto/ai-chat-response.dto';
import {
  SummaryInfoType,
  ZendeskCommentsAiSummaryService,
} from './zendesk-comments-ai-summary.service';
import {
  ZendeskTicket,
  ZendeskTicketDocument,
} from './schemas/zendesk-tickets.schema';
import { Model } from 'mongoose';
import { InjectModel } from '@nestjs/mongoose';
import {
  AiPromptType,
  CustomPromptFieldType,
  ReturnFields,
  TextFormatAI,
} from './dto/find-comments.dto';
import { keys } from 'src/configs/keys';
import OpenAI from 'openai';
import { getChatInstructions } from 'src/sanity/queries';

const client = new OpenAI({
  apiKey: keys.openAI.apiKey,
});

const modelSettings = {
  model: 'gpt-4o',
  temperature: 0.0,
};

@Injectable()
export class ZendeskCommentsAIChatResponseService {
  constructor(
    private zendeskCommentsAiSummaryService: ZendeskCommentsAiSummaryService,
    @InjectModel(ZendeskTicket.name, 'zendesk')
    private zendeskTicketModel: Model<ZendeskTicketDocument>,
  ) {}

  async aiChatResponse(query: AIResponseQueryDto) {
    const ticketData = await this.zendeskTicketModel
      .findOne({
        id: Number(query.ticket_id),
      })
      .populate('requester_id')
      .exec();

    if (!ticketData) {
      throw new NotFoundException('Ticket not found');
    }

    const targetField = {
      ...(ticketData.reservation_id
        ? {
            reservation_id: ticketData.reservation_id,
          }
        : {
            zendesk_user_id: ticketData.requester_id.id,
          }),
    };

    const data = await this.zendeskCommentsAiSummaryService.aiSummary({
      customPromptFieldType: CustomPromptFieldType.Static,
      returnDataOnly: true,
      truncateData: true,
      aiPromptType: AiPromptType.Summary,
      textformat: TextFormatAI.JSON,
      secret: keys.zendeskCommentSecret,
      max_comment_token: 60000,
      returnFields: [
        ReturnFields.commentsInfo,
        ReturnFields.reservationInfo,
        ReturnFields.ticketsInfo,
      ],
      ...targetField,
    });

    const stringifiedData = JSON.stringify(data);

    // Get the ai chat instructions from sanity
    const aiChatResponseInstruction =
      await getChatInstructions('AI_Chat_Response');
    const parsedChatResponseIntruction: SummaryInfoType = JSON.parse(
      aiChatResponseInstruction?.[0]?.description?.code,
    );
    const aiChatInstructions = parsedChatResponseIntruction as any;

    const hyatusAssistantResponse = await client.chat.completions.create({
      model: 'gpt-4o',
      messages: [
        {
          role: 'user',
          content: query.userInput,
        },
        {
          role: 'system',
          content: `
                ${JSON.stringify(aiChatInstructions?.instruction)} ${stringifiedData}
              `,
        },
      ],
      ...modelSettings,
    });

    return hyatusAssistantResponse.choices[0].message.content;
  }
}
