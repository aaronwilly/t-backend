import { ApiProperty } from '@nestjs/swagger';
import { Message } from 'ai';
import { IsArray, IsString } from 'class-validator';

export class CreateZendeskCommentAIAssistantDto {
  @ApiProperty({
    description: 'Slug',
    example: '/zendesk-comments-ai-assistant',
  })
  @IsString({
    message: 'Slug must be a string',
  })
  slug: string;

  @ApiProperty({
    description: 'Zendesk AI Assistant Conversation',
    example: [
      {
        content: 'Hey',
        id: 'msg_V2N4Jai7c44BnFnOhVPT6tea',
        role: 'user',
      },
    ],
  })
  @IsArray({
    message: 'Conversations must be an array',
  })
  conversations: Message[];

  @ApiProperty({
    description: 'Zendesk AI Assistant Thread ID',
    example: '123456',
  })
  @IsString({
    message: 'thread_id must be a string',
  })
  thread_id: string;
}
