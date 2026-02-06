import {
  IsOptional,
  IsNumber,
  IsString,
  IsBoolean,
  IsArray,
  Max,
  IsEnum,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum TextFormatAI {
  PlainText = 'TEXT',
  JSON = 'JSON',
  HTML = 'HTML',
}
export enum CustomPromptFieldType {
  Static = 'static',
  Dynamic = 'dynamic',
}

export enum ReturnFields {
  commentsInfo = 'comments-info',
  logsInfo = 'logs-info',
  reservationInfo = 'reservation-info',
  feedbackWithReview = 'feedbackwithreview-info',
  ticketsInfo = 'ticket-info',
}

export enum AiPromptType {
  Summary = 'summary',
  Attribute = 'attribute',
  ShortSummary = 'short-summary',
}
export class FindCommentsQueryDto {
  @ApiPropertyOptional({ description: 'Reservation ID', example: 142766272 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  reservation_id?: number;

  @ApiPropertyOptional({ description: 'Hyatus User ID', example: 4607 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  user_id?: number;

  @ApiProperty({
    description: 'Secret Key',
    example: 'a8c78a6sdasd8as9d8asd7',
  })
  @IsString({
    message: 'Secret must be a string',
  })
  secret: string;
}
export class FindCommentsSummaryQueryDto {
  @ApiPropertyOptional({ description: 'Ticket ID', example: 66148 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  ticket_id?: number;

  @ApiPropertyOptional({ description: 'Reservation ID', example: 142766272 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  reservation_id?: number;

  @ApiPropertyOptional({ description: 'Max Comment Token', example: 60000 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  @Max(100000, { message: 'max_comment_token cannot exceed 60000' })
  max_comment_token?: number;

  @ApiPropertyOptional({ description: 'Hyatus User ID', example: 4607 })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  hyatus_user_id?: number;

  @ApiPropertyOptional({
    description: 'Zendesk User ID',
    example: 32333759178139,
  })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  zendesk_user_id?: number;

  @ApiProperty({
    description: 'Secret Key',
    example: 'a8c78a6sdasd8as9d8asd7',
  })
  @IsString({ message: 'Secret must be a string' })
  secret: string;

  @ApiPropertyOptional({
    description: 'Custom Prompt',
    example: 'Details of user',
  })
  @IsOptional()
  @IsString({ message: 'Custom Prompt must be a string' })
  customPrompt?: string;

  @ApiPropertyOptional({
    description: 'Custom prompt field type static or dynamic for mapping data',
    default: CustomPromptFieldType.Static,
    enum: CustomPromptFieldType,
  })
  @IsOptional()
  customPromptFieldType: CustomPromptFieldType = CustomPromptFieldType.Static;

  @ApiPropertyOptional({
    description: 'Return Data Only',
    example: 'true',
  })
  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  returnDataOnly: boolean;

  @ApiPropertyOptional({
    description: 'Truncate Data',
    example: 'true',
  })
  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  truncateData: boolean;

  @ApiPropertyOptional({
    description: 'Public comments only',
    nullable: true,
  })
  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  publicCommentsOnly?: boolean;

  @ApiPropertyOptional({
    description:
      'Custom user fields (must be valid JSON). Example: {"requester_name": "John Doe"}',
  })
  @IsString()
  @IsOptional()
  customUserField?: string;

  @ApiProperty({
    description:
      'Array of fields to return. Valid values are: comments-info, logs-info, reservation-info',
    example: ['comments-info', 'logs-info'],
    enum: ReturnFields,
    isArray: true,
  })
  @IsArray()
  @IsString({ each: true })
  @Transform(({ value }) => {
    if (Array.isArray(value)) {
      return value; // Already an array
    }
    return typeof value === 'string' ? value.split(',') : []; // Split if it's a comma-separated string
  })
  returnFields: ReturnFields[];

  @ApiPropertyOptional({
    description: 'AI Prompt type (either "summary" or "attribute")',
    example: AiPromptType.Summary,
    enum: AiPromptType,
  })
  @IsOptional()
  @IsEnum(AiPromptType)
  @Type(() => String)
  aiPromptType: AiPromptType = AiPromptType.Summary; // Default value

  // @ApiPropertyOptional({
  //   description: 'Realtime Summary',
  //   example: false,
  //   default: false,
  // })
  // @IsOptional()
  // @IsBoolean()
  // @Type(() => Boolean)
  // realtimeSummary?: boolean = false;

  @ApiPropertyOptional({
    description: 'Text Format for attributes',
    default: TextFormatAI.JSON,
    enum: TextFormatAI,
  })
  @IsOptional()
  textformat: TextFormatAI;

  @ApiPropertyOptional({
    description: 'Start date for filtering comments (ISO 8601 format)',
    example: '2024-01-01T00:00:00.000Z',
  })
  @IsOptional()
  @IsString()
  startDate?: string;

  @ApiPropertyOptional({
    description: 'End date for filtering comments (ISO 8601 format)',
    example: '2024-12-31T23:59:59.999Z',
  })
  @IsOptional()
  @IsString()
  endDate?: string;
}

export class GetUserAiSummaryQueryDto {
  @ApiProperty({
    description: 'Hyatus User ID',
    example: 4607,
  })
  @IsNumber()
  @Type(() => Number)
  user_id: number;
}

export class GetReservationSummaryQueryDto {
  @ApiProperty({
    description: 'Secret Key',
    example: 'a8c78a6sdasd8as9d8asd7',
  })
  @IsString({
    message: 'Secret must be a string',
  })
  secret: string;

  @ApiProperty({ description: 'Reservation ID', example: 142766272 })
  @IsNumber()
  @Type(() => Number)
  reservation_id: number;

  @ApiPropertyOptional({
    description: 'Refresh Summary',
    example: 'false',
  })
  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  refreshSummary: boolean;
}

export class GetZendeskUserSummaryQueryDto {
  @ApiProperty({
    description: 'Secret Key',
    example: 'a8c78a6sdasd8as9d8asd7',
  })
  @IsString({
    message: 'Secret must be a string',
  })
  secret: string;

  @ApiProperty({ description: 'Zendesk User ID', example: 1268806764950 })
  @IsNumber()
  @Type(() => Number)
  zendesk_user_id: number;

  @ApiPropertyOptional({
    description: 'Refresh Summary',
    example: 'false',
  })
  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  refreshSummary: boolean;
}

export class GetUserIdFromReservationId {
  @ApiProperty({ description: 'Reservation ID', example: 142766272 })
  @IsNumber()
  @Type(() => Number)
  reservation_id: number;
}
export class FindCommentsAttributesQueryDto extends FindCommentsSummaryQueryDto {
  @ApiPropertyOptional({
    description: 'Text Format',
    default: TextFormatAI.JSON,
    enum: TextFormatAI,
  })
  @IsOptional()
  textformat: TextFormatAI;
}
