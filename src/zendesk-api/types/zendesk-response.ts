import { ZendeskComment } from './zendesk-comment';
import { Ticket } from './zendesk-ticket';
import { ZendeskUser } from './zendesk-user';

interface ZendeskCommentResponseWithUsers {
  comments: ZendeskComment[];
  users: ZendeskUser[];
  next_page: string | null;
  previous_page: string | null;
  count: number;
}

interface ZendeskTicketResponse {
  ticket: Ticket;
}

export { ZendeskCommentResponseWithUsers, ZendeskTicketResponse };
