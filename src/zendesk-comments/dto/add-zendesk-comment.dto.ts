import { ApiProperty } from '@nestjs/swagger';

export class ZendeskCommentDto {
  @ApiProperty({
    description: 'Unique identifier of the comment',
    example: 123456,
  })
  id: number;

  @ApiProperty({ description: 'Type of the comment', example: 'Comment' })
  type: string;

  @ApiProperty({ description: 'Author ID of the comment', example: 78910 })
  author_id: number;

  @ApiProperty({
    description: 'Content of the comment in plain text',
    example: 'This is a plain text comment.',
  })
  body: string;

  @ApiProperty({
    description: 'Content of the comment in HTML format',
    example: '<p>This is an HTML comment.</p>',
  })
  html_body: string;

  @ApiProperty({
    description: 'Content of the comment in plain text format',
    example: 'This is a plain text comment.',
  })
  plain_body: string;

  @ApiProperty({
    description: 'Indicates if the comment is public',
    example: true,
  })
  public: boolean;

  @ApiProperty({
    description: 'Attachments associated with the comment',
    type: [Object],
    required: false,
  })
  attachments: any[];

  @ApiProperty({
    description: 'Audit ID associated with the comment',
    example: 112233,
  })
  audit_id: number;

  @ApiProperty({
    description: 'Source information of the comment',
    type: Object,
  })
  via: {
    channel: string;
    source: {
      from: Record<string, unknown>;
      to: Record<string, unknown>;
      rel: any;
    };
  };

  @ApiProperty({
    description: 'Creation timestamp of the comment',
    example: '2024-01-01T12:00:00Z',
  })
  created_at: string;

  @ApiProperty({ description: 'Metadata of the comment', type: Object })
  metadata: {
    system?: {
      location?: string;
      latitude?: number;
      longitude?: number;
    };
    custom?: Record<string, unknown>;
  };
}
