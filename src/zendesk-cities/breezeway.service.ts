import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { HttpService } from '@nestjs/axios';
import * as crypto from 'crypto';
import { keys } from 'src/configs/keys';
import { GuestyService } from 'src/pms/connectorServices/guesty.service';

@Injectable()
export class BreezewayService {
  private readonly rootUrl = 'https://api.breezeway.io';
  private readonly companyId = '9667';
  private readonly encryptionKey = keys.guestyTokenEncryptionKey;
  private readonly algorithm = 'aes-256-cbc';
  private readonly clientId = keys.breezeway.clientId;
  private readonly clientSecret = keys.breezeway.clientSecret;

  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private httpService: HttpService,
    private guestyService: GuestyService,
  ) {}

  private encrypt(text: string): string {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(
      this.algorithm,
      this.encryptionKey,
      iv,
    );
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    return iv.toString('hex') + ':' + encrypted;
  }

  private decrypt(encryptedText: string): string {
    const textParts = encryptedText.split(':');
    const iv = Buffer.from(textParts.shift(), 'hex');
    const encryptedData = textParts.join(':');
    const decipher = crypto.createDecipheriv(
      this.algorithm,
      this.encryptionKey,
      iv,
    );
    let decrypted = decipher.update(encryptedData, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  }

  async authenticateWithClientCredentials(): Promise<{
    access_token: string;
    refresh_token: string;
  }> {
    const url = `${this.rootUrl}/public/auth/v1/`;
    const headers = {
      'Content-Type': 'application/json',
    };
    const data = {
      client_id: this.clientId,
      client_secret: this.clientSecret,
      grant_type: 'client_credentials',
    };
    try {
      const response = await this.guestyService.fetchWithRetry(
        url,
        headers,
        3, // retries
        Math.floor(Math.random() * 2000) + 2000, // random delay 2-4 seconds
        true, // throw errors
        'POST',
        data,
      );
      return {
        access_token: response.access_token,
        refresh_token: response.refresh_token,
      };
    } catch (error) {
      throw new BadRequestException(
        'Failed to authenticate with Breezeway client credentials',
      );
    }
  }

  async getBreezewayToken(): Promise<string> {
    const query =
      'SELECT access_token, refresh_token, expires_at FROM breezeway_sessions ORDER BY id DESC LIMIT 1';
    const sessions = await this.dataSource.query(query);

    if (sessions.length === 0) {
      // If no session exists, authenticate with client credentials
      const tokens = await this.authenticateWithClientCredentials();
      await this.updateSession(tokens.access_token, tokens.refresh_token);
      return tokens.access_token;
    }

    const session = sessions[0];
    const now = new Date();
    const expiresAt = new Date(session.expires_at);

    if (now > new Date(expiresAt.getTime() - 60 * 60 * 1000)) {
      const decryptedRefreshToken = this.decrypt(session.refresh_token);
      const newTokens = await this.refreshToken(decryptedRefreshToken);
      await this.updateSession(newTokens.access_token, newTokens.refresh_token);
      return newTokens.access_token;
    }

    return this.decrypt(session.access_token);
  }

  async refreshToken(
    refreshToken: string,
  ): Promise<{ access_token: string; refresh_token: string }> {
    const url = `${this.rootUrl}/public/auth/v1/refresh`;
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `JWT ${refreshToken}`,
    };

    try {
      const response = await this.guestyService.fetchWithRetry(
        url,
        headers,
        3, // retries
        Math.floor(Math.random() * 2000) + 2000, // random delay 2-4 seconds
        true, // throw errors
        'POST',
      );
      return {
        access_token: response.access_token,
        refresh_token: response.refresh_token,
      };
    } catch (error) {
      throw new BadRequestException('Failed to refresh Breezeway token');
    }
  }

  async updateSession(
    accessToken: string,
    refreshToken: string,
  ): Promise<void> {
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 20);

    const encryptedAccessToken = this.encrypt(accessToken);
    const encryptedRefreshToken = this.encrypt(refreshToken);

    const query = `
      INSERT INTO breezeway_sessions (access_token, refresh_token, expires_at) 
      VALUES (?, ?, ?)
      ON DUPLICATE KEY UPDATE 
        access_token = VALUES(access_token),
        refresh_token = VALUES(refresh_token),
        expires_at = VALUES(expires_at),
        updated_at = CURRENT_TIMESTAMP
    `;

    await this.dataSource.query(query, [
      encryptedAccessToken,
      encryptedRefreshToken,
      expiresAt,
    ]);
  }

  async getBreezewayUsers(): Promise<any[]> {
    const accessToken = await this.getBreezewayToken();
    const url = `${this.rootUrl}/public/inventory/v1/people`;
    const headers = {
      Authorization: `JWT ${accessToken}`,
      'Content-Type': 'application/json',
    };

    try {
      const response = await this.guestyService.fetchWithRetry(
        url,
        headers,
        3, // retries
        Math.floor(Math.random() * 2000) + 2000, // random delay 2-4 seconds
        false, // don't throw errors, return empty array on failure
        'GET',
      );
      return response || [];
    } catch (error) {
      console.error('Failed to fetch Breezeway users:', error);
      return [];
    }
  }

  async getBreezewayCompanies(): Promise<any[]> {
    const accessToken = await this.getBreezewayToken();
    const url = `${this.rootUrl}/public/inventory/v1/companies`;
    const headers = {
      Authorization: `JWT ${accessToken}`,
      'Content-Type': 'application/json',
    };

    try {
      const response = await this.guestyService.fetchWithRetry(
        url,
        headers,
        3, // retries
        Math.floor(Math.random() * 2000) + 2000, // random delay 2-4 seconds
        false, // don't throw errors, return empty array on failure
        'GET',
      );
      return response || [];
    } catch (error) {
      console.error('Failed to fetch Breezeway companies:', error);
      return [];
    }
  }

  async getBreezewayProperties(): Promise<any[]> {
    const accessToken = await this.getBreezewayToken();
    const url = `${this.rootUrl}/public/inventory/v1/property`;
    const headers = {
      Authorization: `JWT ${accessToken}`,
      'Content-Type': 'application/json',
    };

    const params = {
      limit: 100,
      page: 1,
      sort_by: 'created_at',
      sort_order: 'desc',
    };

    // Build URL with query parameters
    const urlWithParams = new URL(url);
    Object.entries(params).forEach(([key, value]) => {
      urlWithParams.searchParams.append(key, value.toString());
    });

    try {
      const response = await this.guestyService.fetchWithRetry(
        urlWithParams.toString(),
        headers,
        3, // retries
        Math.floor(Math.random() * 2000) + 2000, // random delay 2-4 seconds
        false, // don't throw errors, return empty array on failure
        'GET',
      );
      return response?.results || [];
    } catch (error) {
      console.error('Failed to fetch Breezeway properties:', error);
      return [];
    }
  }

  async getBreezewayTasksByPropertyId(
    propertyId: string,
    start: string,
    end: string,
    department: string = 'all',
  ): Promise<any[]> {
    const accessToken = await this.getBreezewayToken();
    const headers = {
      Authorization: `JWT ${accessToken}`,
      'Content-Type': 'application/json',
    };

    // Create URLSearchParams for proper encoding and parameter handling
    const buildQueryParams = (page: number) => {
      const params = new URLSearchParams({
        reference_property_id: propertyId,
        limit: '100',
        page: page.toString(),
        scheduled_date: `${start},${end}`,
      });

      if (department !== 'all') {
        params.append('type_department', department);
      }
      return params;
    };
    try {
      // Build first page URL
      const firstPageParams = buildQueryParams(1);
      const firstPageUrl = `${this.rootUrl}/public/inventory/v1/task/?${firstPageParams.toString()}`;

      // Fetch first page
      const firstResponse = await this.guestyService.fetchWithRetry(
        firstPageUrl,
        headers,
        3, // retries
        Math.floor(Math.random() * 2000) + 2000, // random delay 2-4 seconds
        false, // don't throw errors, return empty array on failure
        'GET',
      );
      let results = firstResponse?.results || [];
      const totalPages = firstResponse?.total_pages || 1;

      // Fetch remaining pages concurrently
      const pagePromises: Array<Promise<any>> = [];
      for (let i = 2; i <= totalPages; i++) {
        const pageParams = buildQueryParams(i);
        const pageUrl = `${this.rootUrl}/public/inventory/v1/task/?${pageParams.toString()}`;

        pagePromises.push(
          this.guestyService.fetchWithRetry(
            pageUrl,
            headers,
            3, // retries
            Math.floor(Math.random() * 2000) + 2000, // random delay 2-4 seconds
            false, // don't throw errors
            'GET',
          ),
        );
      }

      // Wait for all pages to complete
      const pages = await Promise.all(pagePromises);
      for (const response of pages) {
        results = results.concat(response?.results || []);
      }

      return results;
    } catch (error) {
      console.error('Failed to fetch Breezeway tasks:', error);
      console.error('Error details:', error.response?.data);
      return [];
    }
  }

  /**
   * Update assignee IDs for a Breezeway task
   * @param taskId The task ID to update
   * @param assigneeIds Array of assignee IDs to assign to the task
   * @returns Updated task data
   */
  async updateTaskAssignees(
    taskId: number,
    assigneeIds: number[],
  ): Promise<any> {
    const accessToken = await this.getBreezewayToken();
    const url = `${this.rootUrl}/public/inventory/v1/task/${taskId}`;
    const headers = {
      Authorization: `JWT ${accessToken}`,
      'Content-Type': 'application/json',
    };

    const data = {
      assignments: assigneeIds,
    };

    try {
      const response = await this.guestyService.fetchWithRetry(
        url,
        headers,
        3, // retries
        Math.floor(Math.random() * 2000) + 2000, // random delay 2-4 seconds
        true, // throw errors
        'PATCH',
        data,
      );
      return response;
    } catch (error) {
      console.error('Failed to update Breezeway task assignees:', error);
      console.error('Error details:', error.response?.data);
      throw new BadRequestException('Failed to update task assignees');
    }
  }
}
