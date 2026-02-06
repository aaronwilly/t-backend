import { ApiProperty } from '@nestjs/swagger';
import { AddZendeskUserResponseDto } from 'src/zendesk-user/dto/add-zendesk-user-response.dto';
import { ZendeskCommentDto } from './add-zendesk-comment.dto';

export class ZendeskCommentResponseWithUsersDto {
  @ApiProperty({
    description: 'List of Zendesk comments',
    type: [ZendeskCommentDto],
  })
  comments: ZendeskCommentDto[];

  @ApiProperty({
    description: 'List of Zendesk users',
    type: [AddZendeskUserResponseDto],
  })
  users: AddZendeskUserResponseDto[];

  @ApiProperty({
    description: 'URL of the next page',
    example: 'https://api.zendesk.com/comments?page=2',
    required: false,
  })
  next_page?: string | null;

  @ApiProperty({
    description: 'URL of the previous page',
    example: 'https://api.zendesk.com/comments?page=1',
    required: false,
  })
  previous_page?: string | null;

  @ApiProperty({ description: 'Total number of comments', example: 100 })
  count: number;
}
