import { PartialType } from '@nestjs/swagger';
import { CreateZendeskCommentDto } from './create-zendesk-comment.dto';

export class UpdateZendeskCommentDto extends PartialType(
  CreateZendeskCommentDto,
) {}
