interface ZendeskUser {
  id: number;
  url: string;
  name: string;
  email: string;
  created_at: string;
  updated_at: string;
  time_zone: string;
  iana_time_zone: string;
  phone: string;
  shared_phone_number: boolean;
  photo: string | null;
  locale_id: number;
  locale: string;
  organization_id: number | null;
  role: string; // e.g. "end-user"
  verified: boolean;
  external_id: string | null;
  tags: string[];
  alias: string | null;
  active: boolean;
  shared: boolean;
  shared_agent: boolean;
  last_login_at: string | null;
  two_factor_auth_enabled: boolean | null;
  signature: string | null;
  details: string | null;
  notes: string | null;
  role_type: number | null;
  custom_role_id: number | null;
  moderator: boolean;
  ticket_restriction: string | null;
  only_private_comments: boolean;
  restricted_agent: boolean;
  suspended: boolean;
  default_group_id: number | null;
  report_csv: boolean;
  user_fields: ZendeskUserFields;
}

interface ZendeskUserFields {
  admin_portal_url: string | null;
  apartment_internal_name: string | null;
  building_name: string | null;
  city_of_interest: string | null;
  client_type: string | null;
  date_from: string | null;
  date_to: string | null;
  hyatus_user_id: number | null;
  property_id: string | null;
  reservation_id: number | null;
  ru_multiunit_id: number | null;
  slack_id: string | null;
}

export { ZendeskUser };
