import { HttpService } from '@nestjs/axios';
import {
  forwardRef,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { lastValueFrom } from 'rxjs';
import {
  TwoFASession,
  TwoFASessionDocument,
} from '../schemas/two-fa-session.schema';
import { Model } from 'mongoose';
import { Log, LogDocument } from '../schemas/logs.schema';
import {
  DirectPmsAccess,
  DirectPmsAccessDocument,
} from '../schemas/direct-pms-access.schema';
import { UpdatePmsDirectAccessDto } from '../dto/update-pms-direct-access.dto';
import { ApiKey, ApiKeyDocument } from 'src/apikey/schemas/apikey.schema';
import { UsersService } from 'src/users/users.service';
import { GuestyService } from '../connectorServices/guesty.service';

@Injectable()
export class VirtualBrowserActionsHostawayService {
  private readonly baseUrl = 'https://platform.hostaway.com';
  private readonly commonHeaders = {
    'user-agent':
      'Mozilla/5.0 (Windows NT 11.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36',
    'accept-language': 'en-US,en;q=0.9,fr;q=0.8,ar;q=0.7',
  };

  constructor(
    private httpService: HttpService,
    @Inject(forwardRef(() => UsersService))
    private userService: UsersService,
    private guestyService: GuestyService,
    @InjectModel(TwoFASession.name, 'listings')
    private twoFASessionModel: Model<TwoFASessionDocument>,
    @InjectModel(Log.name, 'listings')
    private logModel: Model<LogDocument>,
    @InjectModel(DirectPmsAccess.name, 'listings')
    private directPmsAccessModel: Model<DirectPmsAccessDocument>,
    @InjectModel(ApiKey.name, 'listings')
    private apiKeyModel: Model<ApiKeyDocument>,
  ) {}

  async login(email: string, password: string): Promise<string> {
    const url = `${this.baseUrl}/account/session`;
    const payload = { email, password };
    const headers = { ...this.commonHeaders };

    try {
      const response = await lastValueFrom(
        this.httpService.post(url, payload, { headers }),
      );
      const jwtToken = response.data?.result?.jwt;
      // Create a new session in the database
      const session = new this.twoFASessionModel({
        email,
        jwtToken: jwtToken,
      });
      await session.save();
      return jwtToken;
    } catch (error) {
      if (error.response?.data?.message === '2fa') {
        // Create a new session in the database
        const session = new this.twoFASessionModel({
          email,
        });
        const saveSession = await session.save();

        // Start checking for 2FA code every 3 seconds
        return await this.waitFor2FACodeAndLogin(
          email,
          password,
          saveSession._id.toString(),
        );
      }
    }
  }

  private async waitFor2FACodeAndLogin(
    email: string,
    password: string,
    sessionId: string,
  ): Promise<string> {
    const maxAttempts = 20;
    const delay = 3000;
    const url = `${this.baseUrl}/account/session`;
    const headers = { ...this.commonHeaders };

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      // Find the session by ID (ensures we update the correct document)
      const session = await this.twoFASessionModel.findById(sessionId);

      if (session?.code) {
        try {
          const payload = { email, password, code: session.code };
          const response = await lastValueFrom(
            this.httpService.post(url, payload, { headers }),
          );

          // Atomic update: Add JWT to the same session
          await this.twoFASessionModel.findByIdAndUpdate(
            sessionId,
            { jwtToken: response.data?.result?.jwt },
            { new: true },
          );

          return response.data?.result?.jwt;
        } catch (error) {
          const errorMessage = `2FA verification failed: ${error.response?.data?.message || error.message}`;
          await this.logModel.create({
            log: errorMessage,
            level: 3,
            type: 'error',
          });
          throw new HttpException(errorMessage, HttpStatus.BAD_REQUEST);
        }
      }

      await new Promise((resolve) => setTimeout(resolve, delay));
    }

    const errorMessage = '2FA code not received within 1 minute';
    await this.logModel.create({
      log: errorMessage,
      level: 3,
      type: 'error',
    });
    throw new HttpException(errorMessage, HttpStatus.BAD_REQUEST);
  }

  async updateCode(bodyData: any) {
    try {
      const log = new this.logModel({
        log: JSON.stringify(bodyData),
        level: 1,
        type: '2fa',
      });
      await log.save();

      // Extract email and code from the body data
      const { to_email: email, email_body: emailBody } = bodyData;

      // Extract the 6-digit code from the email body
      const codeMatch = emailBody.match(/\b\d{6}\b/);
      if (!codeMatch) {
        const errorMessage = 'No 6-digit code found in the email body';
        await this.logModel.create({
          log: errorMessage,
          level: 3,
          type: 'error',
        });
        throw new HttpException(errorMessage, HttpStatus.BAD_REQUEST);
      }
      const code = codeMatch[0];

      // Find and update the session
      const session = await this.twoFASessionModel.findOneAndUpdate(
        { email }, // Find by email
        { $set: { code } }, // Update the code
        {
          new: true, // Return the updated document
          sort: { updatedAt: -1 }, // Get the latest session
          upsert: true, // Create a new session if none exists (optional)
        },
      );

      if (!session) {
        const errorMessage = 'Failed to create/update session';
        await this.logModel.create({
          log: errorMessage,
          level: 3,
          type: 'error',
        });
        throw new HttpException(errorMessage, HttpStatus.BAD_REQUEST);
      }

      return session;
    } catch (error) {
      const errorMessage = `Failed to update 2FA code: ${error.message}`;
      await this.logModel.create({
        log: errorMessage,
        level: 3,
        type: 'error',
      });
      throw new HttpException(errorMessage, HttpStatus.BAD_REQUEST);
    }
  }

  async createSeasonalRule(
    email: string,
    channelId: number,
    title: string,
    pricingRules: Array<{
      ruleType: string;
      priceChange: number;
      priceChangeType: string;
      thresholdOne?: number;
      thresholdTwo?: number;
    }>,
    closedForCheckin?: string[],
  ): Promise<any> {
    const session = await this.twoFASessionModel
      .findOne({ email })
      .sort({ updatedAt: -1 });

    if (!session?.jwtToken) {
      const errorMessage = 'No valid session found for this email';
      await this.logModel.create({
        log: errorMessage,
        level: 3,
        type: 'error',
      });
      throw new HttpException(errorMessage, HttpStatus.BAD_REQUEST);
    }

    const url = `${this.baseUrl}/seasonalRules`;
    const headers = {
      ...this.commonHeaders,
      accept: 'application/json',
      jwt: session.jwtToken,
      'Content-Type': 'application/json',
    };

    const payload: any = {
      isRegular: true,
      channelId,
      title,
      pricingRules,
    };

    if (closedForCheckin?.length) {
      payload.closedForCheckin = closedForCheckin;
    }

    try {
      // Use fetchWithRetry for the POST request
      const response = await this.guestyService.fetchWithRetry(
        url,
        headers,
        5, // retries
        3000, // delay (ms)
        true, // throwErrors
        'POST', // method
        payload, // request body
      );

      return response;
    } catch (error) {
      const errorMessage = `Rule creation failed: ${error.response?.data?.message || error.message}`;
      await this.logModel.create({
        log: errorMessage,
        level: 3,
        type: 'error',
      });
      throw new HttpException(
        errorMessage,
        error.response?.status || HttpStatus.BAD_REQUEST,
      );
    }
  }

  async getChannelId(email: string, listingId: string): Promise<any> {
    const session = await this.twoFASessionModel
      .findOne({ email })
      .sort({ updatedAt: -1 });

    if (!session?.jwtToken) {
      const errorMessage = 'No valid session found for this email';
      await this.logModel.create({
        log: errorMessage,
        level: 3,
        type: 'error',
      });
      throw new HttpException(errorMessage, HttpStatus.BAD_REQUEST);
    }

    const url = `${this.baseUrl}/listingSeasonalRules/${listingId}`;
    const headers = {
      ...this.commonHeaders,
      jwt: session.jwtToken,
    };

    try {
      const response = await lastValueFrom(
        this.httpService.get(url, { headers }),
      );
      return response.data;
    } catch (error) {
      const errorMessage = `Failed to get channel ID: ${error.response?.data?.message || error.message}`;
      await this.logModel.create({
        log: errorMessage,
        level: 3,
        type: 'error',
      });
      throw new HttpException(
        errorMessage,
        error.response?.status || HttpStatus.BAD_REQUEST,
      );
    }
  }

  async getExistingRules(
    email: string,
    channelId: number,
    offset = 0,
    limit = 10,
  ): Promise<any> {
    const session = await this.twoFASessionModel
      .findOne({ email })
      .sort({ updatedAt: -1 });

    if (!session?.jwtToken) {
      const errorMessage = 'No valid session found for this email';
      await this.logModel.create({
        log: errorMessage,
        level: 3,
        type: 'error',
      });
      throw new HttpException(errorMessage, HttpStatus.BAD_REQUEST);
    }

    const url = `${this.baseUrl}/seasonalRules?offset=${offset}&limit=${limit}&channelId=${channelId}`;
    const headers = {
      ...this.commonHeaders,
      jwt: session.jwtToken,
    };

    try {
      const response = await lastValueFrom(
        this.httpService.get(url, { headers }),
      );
      return response.data;
    } catch (error) {
      const errorMessage = `Failed to fetch rules: ${error.response?.data?.message || error.message}`;
      await this.logModel.create({
        log: errorMessage,
        level: 3,
        type: 'error',
      });
      throw new HttpException(
        errorMessage,
        error.response?.status || HttpStatus.BAD_REQUEST,
      );
    }
  }

  async getAllExistingRules(
    email: string,
    channelId: number,
  ): Promise<{ status: string; result: any[]; count: number; offset: number }> {
    const limit = 500; // Hostaway's max records per request
    let offset = 0;
    let allRules: any[] = [];
    let totalCount = 0;

    while (true) {
      const pageResponse = await this.getExistingRules(
        email,
        channelId,
        offset,
        limit,
      );

      // Capture totalCount from the first page
      if (offset === 0) {
        totalCount = pageResponse.count;
      }

      // Accumulate results
      allRules = [...allRules, ...pageResponse.result];

      // Exit conditions:
      // 1. Reached total expected records
      // 2. Received empty page (safeguard)
      if (allRules.length >= totalCount || pageResponse.result.length === 0) {
        break;
      }

      offset += limit; // Next page
    }

    return {
      status: 'success',
      result: allRules,
      count: totalCount,
      offset: 0,
    };
  }

  async getExistingRuleToListing({
    email,
    listingId,
  }: {
    email: string;
    listingId: string;
  }): Promise<any> {
    const session = await this.twoFASessionModel
      .findOne({ email })
      .sort({ updatedAt: -1 });

    if (!session?.jwtToken) {
      const errorMessage = 'No valid session found for this email';
      await this.logModel.create({
        log: errorMessage,
        level: 3,
        type: 'error',
      });
      throw new HttpException(errorMessage, HttpStatus.BAD_REQUEST);
    }

    const url = `${this.baseUrl}/listingSeasonalRules/${listingId}`;
    const headers = {
      ...this.commonHeaders,
      jwt: session.jwtToken,
    };

    try {
      const response = await lastValueFrom(
        this.httpService.get(url, { headers }),
      );
      return response.data;
    } catch (error) {
      const errorMessage = `Failed to fetch listing assigned rules: ${error.response?.data?.message || error.message}`;
      await this.logModel.create({
        log: errorMessage,
        level: 3,
        type: 'error',
      });
      throw new HttpException(
        errorMessage,
        error.response?.status || HttpStatus.BAD_REQUEST,
      );
    }
  }

  async deleteRule(email: string, seasonalRuleId: number): Promise<any> {
    // Retrieve the latest session for the email
    const session = await this.twoFASessionModel
      .findOne({ email })
      .sort({ updatedAt: -1 });
    if (!session?.jwtToken) {
      const errorMessage = 'No valid session found for this email';
      await this.logModel.create({
        log: errorMessage,
        level: 3,
        type: 'error',
      });
      throw new HttpException(errorMessage, HttpStatus.BAD_REQUEST);
    }

    const url = `${this.baseUrl}/seasonalRules/${seasonalRuleId}`;
    const headers = {
      ...this.commonHeaders,
      accept: 'application/json',
      jwt: session.jwtToken,
    };

    try {
      const response = await lastValueFrom(
        this.httpService.delete(url, { headers }),
      );
      return response.data;
    } catch (error) {
      const errorMessage = `Failed to delete rule: ${error.response?.data?.message || error.message}`;
      await this.logModel.create({
        log: errorMessage,
        level: 3,
        type: 'error',
      });
      throw new HttpException(
        errorMessage,
        error.response?.status || HttpStatus.BAD_REQUEST,
      );
    }
  }

  async assignRuleToListing(params: {
    listingId: string;
    seasonalRuleId: number;
    channelId: number;
    startDate: string;
    endDate: string;
    email: string;
  }): Promise<any> {
    // Destructure params for easier access
    const { listingId, seasonalRuleId, channelId, startDate, endDate, email } =
      params;

    // Get latest JWT token for the user
    const session = await this.twoFASessionModel
      .findOne({ email })
      .sort({ updatedAt: -1 });

    if (!session?.jwtToken) {
      const errorMessage = 'No valid session found for this email';
      await this.logModel.create({
        log: errorMessage,
        level: 3,
        type: 'error',
      });
      throw new HttpException(errorMessage, HttpStatus.BAD_REQUEST);
    }

    const url = `${this.baseUrl}/listingSeasonalRules/${listingId}`;
    const headers = {
      ...this.commonHeaders,
      jwt: session.jwtToken,
      'Content-Type': 'application/json',
    };
    const payload = {
      startDate,
      endDate,
      seasonalRuleId,
      channelId,
    };

    try {
      // Use fetchWithRetry for the PUT request
      const response = await this.guestyService.fetchWithRetry(
        url,
        headers,
        5, // retries
        3000, // delay (ms)
        true, // throwErrors
        'PUT', // method
        payload, // request body
      );

      return response;
    } catch (error) {
      const errorMessage = `Rule assignment failed: ${error.response?.data?.message || error.message}`;
      await this.logModel.create({
        log: errorMessage,
        level: 3,
        type: 'error',
      });
      throw new HttpException(
        errorMessage,
        error.response?.status || HttpStatus.BAD_REQUEST,
      );
    }
  }

  async getDirectPmsAccessInfo(): Promise<any> {
    // Destructure params for easier access
  }

  async updateDirectPmsAccessInfo(
    email: string,
    updateDto: UpdatePmsDirectAccessDto,
  ): Promise<any> {
    // 1. Find the user
    const user = await this.userService.findUserByEmail({ email });
    if (!user) {
      throw new HttpException('User not found', HttpStatus.NOT_FOUND);
    }

    // 2. Verify the API key exists
    const apiKey = await this.apiKeyModel.findById(updateDto._id);
    if (!apiKey) {
      throw new HttpException('API Key not found', HttpStatus.NOT_FOUND);
    }

    // ** Encrypt the password before saving **
    const encryptedPassword = this.guestyService.encryptToken(
      updateDto.password,
    );

    // 3. Prepare the upsert data
    const upsertData = {
      owner: user._id,
      pms: updateDto.name,
      apiKey: apiKey._id,
      email: updateDto.email,
      password: encryptedPassword,
    };

    try {
      // 4. Perform upsert operation
      const result = await this.directPmsAccessModel.findOneAndUpdate(
        {
          owner: user._id,
          pms: updateDto.name,
          apiKey: apiKey._id,
        },
        upsertData,
        {
          new: true,
          upsert: true, // Creates new doc if doesn't exist
          setDefaultsOnInsert: true,
        },
      );

      return result;
    } catch (error) {
      throw new HttpException(
        `Failed to update PMS access: ${error.message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
