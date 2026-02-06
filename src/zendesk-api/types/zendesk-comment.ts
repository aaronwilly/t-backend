interface ZendeskComment {
  id: number;
  type: string;
  author_id: number;
  body: string;
  html_body: string;
  plain_body: string;
  public: boolean;
  attachments: any[];
  audit_id: number;
  via: {
    channel: string;
    source: {
      from: Record<string, unknown>;
      to: Record<string, unknown>;
      rel: any;
    };
  };
  created_at: Date;
  metadata: {
    system?: {
      location?: string;
      latitude?: number;
      longitude?: number;
    };
    custom?: Record<string, unknown>;
  };
}

export { ZendeskComment };
