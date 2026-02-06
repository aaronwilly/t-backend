import { IsNotEmpty, IsNumber, IsObject, IsString } from 'class-validator';

export class ZendeskWebhookDto {
  @IsNumber()
  @IsNotEmpty()
  account_id: number;

  @IsObject()
  @IsNotEmpty()
  detail: {
    actor_id: string;
    assignee_id: string;
    brand_id: string;
    created_at: string;
    custom_status: string | null;
    description: string;
    external_id: string | null;
    form_id: string;
    group_id: string;
    id: string;
    is_public: boolean;
    organization_id: string | null;
    priority: string | null;
    requester_id: string;
    status: string;
    subject: string;
    submitter_id: string;
    tags: string | null;
    type: string;
    updated_at: string;
    via: {
      channel: string;
    };
  };

  @IsObject()
  @IsNotEmpty()
  event: {
    current: string;
    previous: string;
  };

  @IsString()
  @IsNotEmpty()
  id: string;

  @IsString()
  @IsNotEmpty()
  subject: string;

  @IsString()
  @IsNotEmpty()
  time: string;

  @IsString()
  @IsNotEmpty()
  type: string;

  @IsString()
  @IsNotEmpty()
  zendesk_event_version: string;
}
