import { BadRequestException, Injectable } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import {
  ZendeskCommentResponseWithUsers,
  ZendeskTicketResponse,
} from './types/zendesk-response';
import { ZendeskUser } from './types/zendesk-user';
import { keys } from 'src/configs/keys';

@Injectable()
export class ZendeskApiService {
  private readonly zendeskBaseUrl: string;
  private readonly headers: Record<string, string>;

  constructor(private httpService: HttpService) {
    const subdomain = process.env.ZENDESK_SUBDOMAIN;
    const email = process.env.ZENDESK_EMAIL;
    const apiToken = process.env.ZENDESK_API_TOKEN;

    if (!subdomain || !email || !apiToken) {
      throw new BadRequestException(
        'Zendesk credentials are not fully configured.',
      );
    }

    this.zendeskBaseUrl = `https://${subdomain}.zendesk.com/api/v2`;
    const auth = Buffer.from(`${email}/token:${apiToken}`).toString('base64');
    this.headers = {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    };
  }

  async fetchZendeskComments(
    id: number,
  ): Promise<ZendeskCommentResponseWithUsers> {
    const url = `${this.zendeskBaseUrl}/tickets/${id}/comments?include_inline_images=true&include=users`;

    try {
      const response = await firstValueFrom(
        this.httpService.get(url, { headers: this.headers }),
      );
      return response?.data;
    } catch (error) {
      throw new BadRequestException(error.response.data);
    }
  }

  async fetchZendeskTickets(id: number): Promise<ZendeskTicketResponse> {
    const url = `${this.zendeskBaseUrl}/tickets/${id}`;

    try {
      const response = await firstValueFrom(
        this.httpService.get(url, { headers: this.headers }),
      );
      return response?.data;
    } catch (error) {
      throw new BadRequestException(error.response.data);
    }
  }

  async fetchZendeskUsers(id: number): Promise<{
    user: ZendeskUser;
  }> {
    const url = `${this.zendeskBaseUrl}/users/${id}`;

    try {
      const response = await firstValueFrom(
        this.httpService.get(url, { headers: this.headers }),
      );
      return response?.data;
    } catch (error) {
      throw new BadRequestException(error.response.data);
    }
  }

  async fetchThreads(id: number): Promise<number> {
    const url = `https://api.rentalsunited.com/api/messaging/threads/${id}`;
    const auth = Buffer.from(
      `${keys.rentalUnited.username}:${keys.rentalUnited.password}`,
    ).toString('base64');

    try {
      const response = await firstValueFrom(
        this.httpService.get(url, {
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/json',
          },
        }),
      );

      return response?.data?.ParentID;
    } catch (error) {
      throw new BadRequestException(error.response.data);
    }
  }

  async fetchConversationLog(ticketId: number): Promise<{
    events: any[];
    links?: {
      next?: string;
      prev?: string;
    };
    meta?: {
      after_cursor?: string;
      before_cursor?: string;
      has_more?: boolean;
    };
  }> {
    const url = `${this.zendeskBaseUrl}/tickets/${ticketId}/conversation_log.json`;

    try {
      const response = await firstValueFrom(
        this.httpService.get(url, { headers: this.headers }),
      );
      return response?.data;
    } catch (error) {
      throw new BadRequestException(error.response?.data || error.message);
    }
  }

  async getCustomObjectByObjectRef(reservationObject: number) {
    // Build request URL
    const url = `${this.zendeskBaseUrl}/custom_objects/reservation_id/records/${reservationObject}/`;

    try {
      // Make the request via NestJS' HttpService, which is Axios under the hood
      const response = await firstValueFrom(
        this.httpService.get(url, { headers: this.headers }),
      );

      // Parse the "custom_object_record"
      const customObjectRecord = response.data?.custom_object_record;

      return customObjectRecord;
    } catch (error) {
      // If the request fails, we transform the error to a NestJS-friendly exception
      throw new BadRequestException(error.response?.data || error.message);
    }
  }

  async fetchZendeskUserIdentities(userId: number): Promise<{
    identities: Array<{
      id: number;
      url: string;
      user_id: number;
      type: string;
      value: string;
      verified: boolean;
      primary: boolean;
      created_at: string;
      updated_at: string;
      deliverable_state?: string;
      undeliverable_count?: number;
      verified_at?: string;
      verification_method?: string;
    }>;
  }> {
    const url = `${this.zendeskBaseUrl}/users/${userId}/identities`;

    try {
      const response = await firstValueFrom(
        this.httpService.get(url, { headers: this.headers }),
      );
      return response?.data;
    } catch (error) {
      throw new BadRequestException(error.response?.data || error.message);
    }
  }

  /**
   * Search for a Zendesk user by email or phone
   * @param query - Email or phone number to search for
   * @returns The first matching Zendesk user or null if not found
   */
  async searchZendeskUser(query: string): Promise<ZendeskUser | null> {
    const url = `${this.zendeskBaseUrl}/users/search.json?query=${encodeURIComponent(query)}`;

    try {
      const response = await firstValueFrom(
        this.httpService.get(url, { headers: this.headers }),
      );
      const users = response?.data?.users || [];
      return users.length > 0 ? users[0] : null;
    } catch (error) {
      // If user not found, return null instead of throwing
      if (error.response?.status === 404) {
        return null;
      }
      throw new BadRequestException(error.response?.data || error.message);
    }
  }

  /**
   * Search for a Zendesk user with retry logic (for recently created users)
   * @param query - Email or phone number to search for
   * @param maxAttempts - Maximum number of retry attempts (default: 4)
   * @param delayMs - Delay between retries in milliseconds (default: 2000)
   * @returns The found Zendesk user or null
   */
  async searchZendeskUserWithRetry(
    query: string,
    maxAttempts: number = 4,
    delayMs: number = 2000,
  ): Promise<ZendeskUser | null> {
    let attempts = 0;
    let user: ZendeskUser | null = null;

    while (attempts < maxAttempts) {
      user = await this.searchZendeskUser(query);
      if (user) {
        return user;
      }
      attempts++;
      if (attempts < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }

    return null;
  }

  /**
   * Create a new Zendesk user
   * @param userData - User data including name, email, and phone
   * @returns The created Zendesk user
   */
  async createZendeskUser(userData: {
    name: string;
    email?: string;
    phone?: string;
  }): Promise<ZendeskUser> {
    const url = `${this.zendeskBaseUrl}/users.json`;

    const payload: any = {
      user: {
        name: userData.name,
      },
    };

    if (userData.email) {
      payload.user.email = userData.email;
    }

    if (userData.phone) {
      payload.user.phone = userData.phone;
    }

    try {
      const response = await firstValueFrom(
        this.httpService.post(url, payload, { headers: this.headers }),
      );
      return response?.data?.user;
    } catch (error) {
      throw new BadRequestException(error.response?.data || error.message);
    }
  }

  /**
   * Update a Zendesk user's email or phone
   * @param userId - Zendesk user ID
   * @param updates - Fields to update (email and/or phone)
   * @returns The updated Zendesk user
   */
  async updateZendeskUser(
    userId: number,
    updates: {
      email?: string;
      phone?: string;
      name?: string;
    },
  ): Promise<ZendeskUser> {
    const url = `${this.zendeskBaseUrl}/users/${userId}.json`;

    const payload: any = {
      user: {},
    };

    if (updates.email !== undefined) {
      payload.user.email = updates.email;
    }

    if (updates.phone !== undefined) {
      payload.user.phone = updates.phone;
    }

    if (updates.name !== undefined) {
      payload.user.name = updates.name;
    }

    try {
      const response = await firstValueFrom(
        this.httpService.put(url, payload, { headers: this.headers }),
      );
      return response?.data?.user;
    } catch (error) {
      throw new BadRequestException(error.response?.data || error.message);
    }
  }

  /**
   * Update a Zendesk ticket
   * @param ticketId - Zendesk ticket ID
   * @param updates - Fields to update (subject, status, priority, etc.)
   * @returns The updated Zendesk ticket
   */
  async updateZendeskTicket(
    ticketId: number,
    updates: {
      subject?: string;
      status?: string;
      priority?: string;
      comment?: { body: string; public?: boolean };
      [key: string]: any;
    },
  ): Promise<any> {
    const url = `${this.zendeskBaseUrl}/tickets/${ticketId}.json`;

    const payload: any = {
      ticket: {},
    };

    // Add all update fields to the ticket object
    Object.keys(updates).forEach((key) => {
      if (updates[key] !== undefined) {
        payload.ticket[key] = updates[key];
      }
    });

    try {
      const response = await firstValueFrom(
        this.httpService.put(url, payload, { headers: this.headers }),
      );
      return response?.data?.ticket;
    } catch (error) {
      throw new BadRequestException(error.response?.data || error.message);
    }
  }
}
