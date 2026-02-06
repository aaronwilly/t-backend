export interface Via {
  channel: string;
  source: {
    from: Record<string, unknown>;
    to: Record<string, unknown>;
    rel: string | null;
  };
}

export interface CustomField {
  id: number;
  value: unknown;
}

export interface SatisfactionRating {
  score: string;
}

export interface Field {
  id: number;
  value: unknown;
}

export interface Ticket {
  url: string;
  id: number;
  external_id: string | null;
  via: Via;
  created_at: Date;
  updated_at: Date;
  generated_timestamp: number;
  type: string | null;
  subject: string;
  raw_subject: string;
  description: string;
  priority: string;
  status: string;
  recipient: string;
  requester_id: number;
  submitter_id: number;
  assignee_id: number;
  organization_id: number;
  group_id: number;
  collaborator_ids: number[];
  follower_ids: number[];
  email_cc_ids: number[];
  forum_topic_id: number | null;
  problem_id: number | null;
  has_incidents: boolean;
  is_public: boolean;
  due_at: string | null;
  tags: string[];
  custom_fields: CustomField[];
  satisfaction_rating: SatisfactionRating;
  sharing_agreement_ids: number[];
  custom_status_id: number;
  encoded_id: string;
  fields: Field[];
  followup_ids: number[];
  ticket_form_id: number;
  brand_id: number;
  allow_channelback: boolean;
  allow_attachments: boolean;
  from_messaging_channel: boolean;
}
