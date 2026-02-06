import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('reservations_daily')
export class ReservationsDaily {
  @PrimaryColumn()
  reservation_id: string;

  @Column()
  multiunit_id: string;

  @Column()
  property_id: string;

  @Column({ type: 'datetime', nullable: true })
  last_mod: Date;

  @Column({ nullable: true })
  date_from: string;

  @Column({ nullable: true })
  date_to: string;

  @Column({ nullable: true })
  number_of_guests: string;

  @Column({ type: 'float', nullable: true })
  ru_price: number;

  @Column({ type: 'float', nullable: true })
  client_price: number;

  @Column({ type: 'float', nullable: true })
  already_paid: number;

  @Column({ type: 'float', nullable: true })
  after_fees: number;

  @Column({ type: 'float', nullable: true })
  chargeable_price: number;

  @Column({ nullable: true })
  name: string;

  @Column({ nullable: true })
  sur_name: string;

  @Column({ nullable: true })
  email: string;

  @Column({ nullable: true })
  phone: string;

  @Column({ nullable: true })
  creator: string;

  @Column({ nullable: true })
  is_archived: string;

  @Column({ nullable: true })
  cancel_type_id: string;

  @Column({ nullable: true })
  guest_address: string;

  @Column({ nullable: true })
  zip_code: string;

  @Column({ nullable: true })
  country_id: string;

  @Column({ nullable: true })
  comments: string;

  @Column({ type: 'int', nullable: true })
  units: number;

  @Column({ nullable: true })
  payment_schedule: string;

  @Column({ nullable: true })
  payment_schedule_v2: string;

  @Column({ nullable: true })
  channel_name: string;

  @Column({ type: 'float', nullable: true })
  user_id: number;

  @Column({ type: 'float', nullable: true })
  cleaning_fee: number;

  @Column({ nullable: true })
  res_apa_id: string;

  @Column({ type: 'float', nullable: true })
  length_of_stay: number;

  @Column({ type: 'float', nullable: true })
  nightly_rate_with_fee: number;

  @Column({ type: 'float', nullable: true })
  nightly_rate_less_local_tax: number;

  @Column({ type: 'float', nullable: true })
  nightly_rate: number;

  @Column({ type: 'float', nullable: true })
  early_checkin: number;

  @Column({ type: 'float', nullable: true })
  late_checkout: number;

  @Column({ type: 'datetime', nullable: true })
  last_modified_res_cols: Date;

  @Column({ type: 'datetime', nullable: true })
  date_inquiry_created: Date;

  @Column({ nullable: true })
  parent_reservation_id: string;

  @Column({ type: 'float', nullable: true })
  hide_content: number;

  @Column({ type: 'float', nullable: true })
  locked_unit_assignment: number;

  @Column({ nullable: true })
  subunit_ru_multiunit_id: string;

  @Column({ type: 'float', nullable: true })
  owner_payout: number;

  @Column({ nullable: true })
  zendesk_custom_object_id: string;

  @Column({ nullable: true })
  address: string;

  @Column({ type: 'float', nullable: true })
  breezeway_id: number;

  @Column({ type: 'float', nullable: true })
  white_label: number;

  @Column({ nullable: true })
  white_label_text: string;

  @Column({ type: 'float', nullable: true })
  local_tax: number;

  @Column({ type: 'float', nullable: true })
  after_tax: number;

  @Column({ type: 'float', nullable: true })
  channel_fee: number;

  @Column({ type: 'float', nullable: true })
  credit_card_fee: number;

  @Column({ type: 'float', nullable: true })
  cancellation_fee_manual: number;

  @Column({ type: 'float', nullable: true })
  cancellation_fee_default: number;

  @Column({ type: 'float', nullable: true })
  pet_fee: number;

  @Column({ type: 'float', nullable: true })
  midstay_rating: number;

  @Column({ nullable: true })
  reservation_status: string;

  @Column({ nullable: true })
  channel_res_id: string;

  @Column({ type: 'float', nullable: true })
  internal_note_sent: number;

  @Column({ type: 'float', nullable: true })
  vrbo_fee_waived: number;

  @Column({ nullable: true })
  zendesk_user_id: string;

  @Column({ nullable: true })
  zendesk_channel_ticket_id: string;

  @Column({ type: 'float', nullable: true })
  vip_expedia: number;

  @Column({ type: 'float', nullable: true })
  booked_on_behalf_of: number;

  @Column({ type: 'datetime', nullable: true })
  cancelled_on: Date;

  @Column({ nullable: true })
  cancellation_policy_text: string;

  @Column({ type: 'float', nullable: true })
  cancellation_fee: number;

  @Column({ type: 'float', nullable: true })
  stolen: number;

  @Column({ nullable: true })
  initial_reservation_note: string;

  @Column({ type: 'float', nullable: true })
  country_code: number;

  @Column({ nullable: true })
  country: string;

  @Column({ type: 'float', nullable: true })
  payments_processing_total: number;

  @Column({ nullable: true })
  company_name: string;

  @Column({ nullable: true })
  company_tax_id: string;

  @Column({ type: 'float', nullable: true })
  guest_had_issue: number;

  @Column({ type: 'float', nullable: true })
  gptpricing_posted_rate: number;

  @Column({ type: 'float', nullable: true })
  cleaning_complaint: number;

  @Column({ type: 'float', nullable: true })
  guest_state: number;

  @Column({ nullable: true })
  guest_email: string;

  @Column({ type: 'float', nullable: true })
  gpt_guest_had_issue: number;

  @Column({ type: 'float', nullable: true })
  breezeway_cleaning_id: number;

  @Column({ type: 'float', nullable: true })
  gpt_sentiment: number;

  @Column({ type: 'float', nullable: true })
  internal_cleaning_cost_res: number;

  @Column({ type: 'float', nullable: true })
  gpt_short_summary: number;

  @Column({ type: 'float', nullable: true })
  gpt_short_summary_updated_time: number;

  @Column({ type: 'float', nullable: true })
  gpt_cleanliness_highlighted: number;

  @Column({ nullable: true })
  gpt_cleaning_complaint_reason: string;

  @Column({ nullable: true })
  gpt_satisfaction_core_negative: string;

  @Column({ nullable: true })
  gpt_satisfaction_core_positive: string;

  @Column({ type: 'float', nullable: true })
  gpt_apartment_decaying: number;

  @Column({ nullable: true })
  gpt_apartment_decaying_core: string;

  @Column({ type: 'float', nullable: true })
  gpt_missing_essentials: number;

  @Column({ nullable: true })
  gpt_missing_essentials_items: string;

  @Column({ type: 'datetime', nullable: true })
  guest_review_expiration_date: Date;

  @Column({ type: 'float', nullable: true })
  gpt_maintenance_generated: number;

  @Column({ type: 'float', nullable: true })
  sub_channel: number;

  @Column({ nullable: true })
  date_created: string;

  @Column({ type: 'float', nullable: true })
  already_paid_nightly: number;

  @Column({ type: 'int', nullable: true })
  LOS: number;

  @Column({ nullable: true })
  los_groups: string;

  @Column({ nullable: true })
  date: string;

  @Column({ nullable: true })
  date_key_unit_count: string;

  @Column({ type: 'int', nullable: true })
  unit_count: number;

  @Column({ nullable: true })
  date_updated: string;

  @Column({ type: 'int', nullable: true })
  row_number: number;

  @Column({ nullable: true })
  reservation_date_key: string;
}
