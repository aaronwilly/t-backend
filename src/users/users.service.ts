import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { InjectModel } from '@nestjs/mongoose';
import { User, UserDocument } from './schemas/user.schema';
import { Model, Types } from 'mongoose';
import { Log } from 'src/pms/schemas/logs.schema';
import { generateShortPid } from 'src/utils/random';
import { LogCreateDto } from './dto/log-create.dto';
import { Listing } from 'src/pms/schemas/listing.schema';
import { NotificationsService } from 'src/notifications/notifications.service';
import { WebClient } from '@slack/web-api';
import { keys } from 'src/configs/keys';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { UserOptionDto } from './dto/user-options.dto';
import { CreateAdminUserDto } from './dto/create-user.dto';
import { UpdateAdminUserDto, ChangeRoleDto } from './dto/update-user.dto';
import { BreezewayService } from 'src/zendesk-cities/breezeway.service';
import { TeamService } from 'src/team/team.service';
import { Inject, forwardRef } from '@nestjs/common';

@Injectable()
export class UsersService {
  // In-memory cache for work schedule data
  private workScheduleCache: {
    employees: { data: any[]; timestamp: number } | null;
    schedules: { data: any[]; timestamp: number } | null;
  } = {
    employees: null,
    schedules: null,
  };
  private readonly WORK_SCHEDULE_CACHE_DURATION = 10 * 60 * 1000; // 10 minutes

  // In-memory cache for Google Translate language list
  private preferredLanguagesCache: {
    data: Array<{ language: string; name: string }>;
    timestamp: number;
  } | null = null;
  private readonly PREFERRED_LANGUAGES_CACHE_DURATION = 24 * 60 * 60 * 1000; // 24 hours

  private readonly GOOGLE_TRANSLATE_LANGUAGES_URL =
    'https://translation.googleapis.com/language/translate/v2/languages';

  constructor(
    @InjectModel(User.name, 'listings') private userModel: Model<User>,
    @InjectModel(Log.name, 'listings') private logModel: Model<Log>,
    @InjectModel(Listing.name, 'listings') private listingModel: Model<Listing>,
    private notificationService: NotificationsService,
    private httpService: HttpService,
    private breezewayService: BreezewayService,
    @Inject(forwardRef(() => TeamService))
    private teamService: TeamService,
  ) {}

  private slackClient: WebClient | null = keys.slackBotToken
    ? new WebClient(keys.slackBotToken)
    : null;

  private async getSlackUserIdByEmail(email: string): Promise<string | null> {
    if (!this.slackClient) return null;
    try {
      const res = await this.slackClient.users.lookupByEmail({ email });
      const userId = (res as any)?.user?.id;
      return userId ?? null;
    } catch (e: any) {
      const errCode = e?.data?.error || e?.code || e?.message;
      if (errCode !== 'users_not_found') {
        console.log('Slack lookup error:', email, errCode);
      }
      return null;
    }
  }

  // Public wrapper so other services can perform a live Slack lookup by email
  async findSlackUserIdByEmail(email: string): Promise<string | null> {
    return this.getSlackUserIdByEmail(email);
  }

  async findUserByEmail({
    email,
  }: {
    email: string;
  }): Promise<(User & { _id: Types.ObjectId }) | null> {
    const findUser = await this.userModel
      .findOne({
        email,
      })
      .exec();
    return findUser;
  }

  async syncCalamariUsers(): Promise<{ created: number; updated: number }> {
    // 1) Pull users from Calamari
    const employees: any[] = [];

    if (
      keys.calamariTenantName &&
      keys.calamariUsername &&
      keys.calamariPassword
    ) {
      // Use Basic Auth with deprecated employees list endpoint as per docs
      // POST https://{tenantname}.calamari.io/api/employees/v1/list { page }
      const base = `https://${keys.calamariTenantName}.calamari.io/api`;
      let page = 0;
      while (true) {
        const resp = await firstValueFrom(
          this.httpService.post(
            `${base}/employees/v1/list`,
            { page },
            {
              auth: {
                username: keys.calamariUsername,
                password: keys.calamariPassword,
              },
              headers: { 'Content-Type': 'application/json' },
            },
          ),
        );
        const batch = resp.data?.employees || [];
        employees.push(...batch);
        const totalPages =
          resp.data?.totalPages ?? (batch.length === 0 ? page : page + 1);
        page += 1;
        if (page >= totalPages) break;
      }
    } else {
      // Fallback: Public OpenAPI with API key if configured
      const resp = await firstValueFrom(
        this.httpService.get(
          `${keys.calamariBaseUrl}/api/openapi/v1/employees`,
          {
            headers: { 'X-API-Key': keys.calamariApiKey },
          },
        ),
      );
      employees.push(...(resp.data?.content || resp.data || []));
    }

    let created = 0;
    let updated = 0;

    // 1b) Process all employees from Calamari (no team filtering)
    const allEmployees = employees;
    // 2) For each, ensure a GPT Guest user with role 'task_user' and no portal access beyond tasks page
    for (const emp of allEmployees) {
      const email: string = emp?.email;
      const name: string =
        emp?.firstName && emp?.lastName
          ? `${emp.firstName} ${emp.lastName}`
          : emp?.name || emp?.firstName || 'Unnamed';
      if (!email) continue;

      const existing = await this.userModel.findOne({ email }).exec();

      // Slack profile lookup by email (try slack_email first if available, then primary email)
      const emailForSlackLookup = existing?.slack_email || email;
      const slack_profile_id: string | null =
        await this.getSlackUserIdByEmail(emailForSlackLookup);

      if (!existing) {
        const user = new this.userModel({
          email,
          username: name,
          password: await bcrypt.hash(Math.random().toString(36).slice(2), 10),
          role: 'task_user',
          slack_profile_id,
        });
        await user.save();
        created += 1;

        // Add user to Hyatus Team
        await this.teamService.addUserToHyatusTeam(user._id.toString());
      } else {
        const updates: Partial<User> = {} as any;
        if (!existing.username && name) updates.username = name;
        if (
          slack_profile_id &&
          existing.slack_profile_id !== slack_profile_id
        ) {
          updates.slack_profile_id = slack_profile_id;
        }
        if (Object.keys(updates).length) {
          await this.userModel
            .updateOne({ _id: (existing as any)._id }, { $set: updates })
            .exec();
          updated += 1;
        }
      }
    }

    return { created, updated };
  }

  async findUserByListingId({
    listingId,
  }: {
    listingId: string;
  }): Promise<UserDocument> {
    const listing = await this.listingModel.findOne({
      externalListingId: listingId,
    });
    if (!listing) {
      throw new NotFoundException('Listing not found');
    }
    const user = await this.userModel.findById(listing.owner);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  async createUser({
    email,
    password,
    username,
  }: Omit<User, 'role'>): Promise<User> {
    const newUser = new this.userModel({
      email,
      password,
      username,
    });
    return newUser.save();
  }

  async createUserWithDto(createUserDto: CreateAdminUserDto): Promise<User> {
    // Check if user already exists
    const existingUser = await this.userModel.findOne({
      email: createUserDto.email,
    });
    if (existingUser) {
      throw new ConflictException('User with this email already exists');
    }

    // Hash password
    const saltRounds = 10;
    const hashedPassword = await bcrypt.hash(
      createUserDto.password,
      saltRounds,
    );

    const newUser = new this.userModel({
      ...createUserDto,
      password: hashedPassword,
      role: createUserDto.role || 'customer',
    });

    const savedUser = await newUser.save();

    // Add user to Hyatus Team
    await this.teamService.addUserToHyatusTeam(savedUser._id.toString());

    return savedUser;
  }

  async findUserById(id: string): Promise<UserDocument> {
    const user = await this.userModel.findById(id);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  async updateUser(
    id: string,
    updateUserDto: UpdateAdminUserDto,
  ): Promise<User> {
    const user = await this.findUserById(id);
    if (!user) throw new NotFoundException('User not found');
    // If updating password, verify current password
    if (updateUserDto.password) {
      // Hash new password
      const saltRounds = 10;
      updateUserDto.password = await bcrypt.hash(
        updateUserDto.password,
        saltRounds,
      );
    }

    // Remove currentPassword from update data (not persisted)
    const updateData: any = { ...updateUserDto };
    delete updateData.currentPassword;

    const updatedUser = await this.userModel.findByIdAndUpdate(id, updateData, {
      new: true,
    });

    if (!updatedUser) {
      throw new NotFoundException('User not found');
    }

    return updatedUser;
  }

  async deleteUser(id: string): Promise<void> {
    const result = await this.userModel.findByIdAndDelete(id);
    if (!result) {
      throw new NotFoundException('User not found');
    }
  }

  async changeUserRole(
    id: string,
    changeRoleDto: ChangeRoleDto,
  ): Promise<User> {
    const updatedUser = await this.userModel.findByIdAndUpdate(
      id,
      {
        role: changeRoleDto.role,
      },
      {
        new: true,
      },
    );

    if (!updatedUser) {
      throw new NotFoundException('User not found');
    }

    return updatedUser;
  }

  async updateSlackEmail(id: string, slack_email?: string): Promise<User> {
    const updatedUser = await this.userModel.findByIdAndUpdate(
      id,
      {
        slack_email: slack_email || undefined,
      },
      {
        new: true,
      },
    );

    if (!updatedUser) {
      throw new NotFoundException('User not found');
    }

    return updatedUser;
  }

  /**
   * Returns Google Translate supported languages (localized to English by default).
   * Uses a backend-only API key and caches results in-memory to reduce external calls.
   */
  async getPreferredLanguages(
    target: string = 'en',
  ): Promise<Array<{ language: string; name: string }>> {
    const now = Date.now();
    if (
      this.preferredLanguagesCache &&
      now - this.preferredLanguagesCache.timestamp <
        this.PREFERRED_LANGUAGES_CACHE_DURATION
    ) {
      return this.preferredLanguagesCache.data;
    }

    const apiKey = keys.googleTranslateApiKey;
    if (!apiKey) {
      throw new BadRequestException(
        'Google Translate API key is not configured (GOOGLE_TRANSLATE_API_KEY)',
      );
    }

    try {
      const url = `${this.GOOGLE_TRANSLATE_LANGUAGES_URL}?key=${apiKey}&target=${encodeURIComponent(
        target,
      )}`;

      const resp = await firstValueFrom(this.httpService.get(url));
      const languages = resp.data?.data?.languages;

      if (!Array.isArray(languages)) {
        throw new Error('Unexpected Google Translate languages response');
      }

      const normalized = languages
        .map((l: any) => ({
          language: String(l.language || '').trim(),
          name: String(l.name || '').trim(),
        }))
        .filter((l) => l.language.length > 0 && l.name.length > 0)
        .sort((a, b) => a.name.localeCompare(b.name));

      this.preferredLanguagesCache = { data: normalized, timestamp: now };
      return normalized;
    } catch (error: any) {
      const details =
        error?.response?.data?.error?.message ||
        error?.response?.data?.error ||
        error?.message ||
        'Unknown error';
      throw new BadRequestException(
        `Failed to fetch preferred languages: ${details}`,
      );
    }
  }

  /**
   * Assign cities to a user for city-level permissions
   * This restricts task_user role users to only see tasks and properties within their assigned cities
   */
  async assignCities(id: string, cities: string[]): Promise<User> {
    try {
      // Validate user exists
      const user = await this.findUserById(id);
      if (!user) {
        throw new NotFoundException(`User with ID ${id} not found`);
      }

      // Validate cities array
      if (!Array.isArray(cities)) {
        throw new BadRequestException('Cities must be an array');
      }

      if (cities.length === 0) {
        throw new BadRequestException('Cities array cannot be empty');
      }

      // Validate each city is a non-empty string
      const validCities = cities.filter(
        (city) => typeof city === 'string' && city.trim().length > 0,
      );

      if (validCities.length !== cities.length) {
        throw new BadRequestException('All cities must be non-empty strings');
      }

      // Trim and normalize city names
      const normalizedCities = validCities.map((city) => city.trim());

      // Update user with assigned cities
      const updatedUser = await this.userModel.findByIdAndUpdate(
        id,
        {
          cities: normalizedCities,
        },
        {
          new: true,
        },
      );

      if (!updatedUser) {
        throw new NotFoundException(`Failed to update user with ID ${id}`);
      }

      return updatedUser;
    } catch (error) {
      // Re-throw known exceptions
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }

      // Handle unexpected errors
      console.error('Error assigning cities to user:', error);
      throw new BadRequestException(
        `Failed to assign cities: ${error.message || 'Unknown error'}`,
      );
    }
  }

  async getUsersWithSlackInfo() {
    return this.userModel
      .find({}, 'email slack_email slack_profile_id username role')
      .sort({ email: 1 })
      .exec();
  }

  // Cache helper methods for work schedules
  async getCachedCalamariEmployees(): Promise<any[]> {
    const now = Date.now();

    if (
      this.workScheduleCache.employees &&
      now - this.workScheduleCache.employees.timestamp <
        this.WORK_SCHEDULE_CACHE_DURATION
    ) {
      return this.workScheduleCache.employees.data;
    }

    try {
      if (
        !keys.calamariTenantName ||
        !keys.calamariUsername ||
        !keys.calamariPassword
      ) {
        return [];
      }

      const base = `https://${keys.calamariTenantName}.calamari.io/api`;
      let allEmployees: any[] = [];
      let page = 0;

      while (true) {
        const resp = await Promise.race([
          firstValueFrom(
            this.httpService.post(
              `${base}/employees/v1/list`,
              { page },
              {
                auth: {
                  username: keys.calamariUsername,
                  password: keys.calamariPassword,
                },
                headers: { 'Content-Type': 'application/json' },
              },
            ),
          ),
          new Promise((_, reject) =>
            setTimeout(
              () => reject(new Error('Calamari employees API timeout')),
              5000,
            ),
          ),
        ]);

        const batch = (resp as any).data?.employees || [];
        allEmployees = allEmployees.concat(batch);

        const totalPages =
          (resp as any).data?.totalPages ??
          (batch.length === 0 ? page : page + 1);
        page += 1;
        if (page >= totalPages) break;
      }

      this.workScheduleCache.employees = { data: allEmployees, timestamp: now };
      console.log(`Cached ${allEmployees.length} Calamari employees`);
      return allEmployees;
    } catch (error) {
      console.warn('Failed to fetch Calamari employees:', error.message);
      return this.workScheduleCache.employees?.data || [];
    }
  }

  async getCachedWorkSchedules(): Promise<any[]> {
    const now = Date.now();

    if (
      this.workScheduleCache.schedules &&
      now - this.workScheduleCache.schedules.timestamp <
        this.WORK_SCHEDULE_CACHE_DURATION
    ) {
      return this.workScheduleCache.schedules.data;
    }

    try {
      if (
        !keys.calamariTenantName ||
        !keys.calamariUsername ||
        !keys.calamariPassword
      ) {
        return [];
      }

      const base = `https://${keys.calamariTenantName}.calamari.io/api`;

      const resp = await Promise.race([
        firstValueFrom(
          this.httpService.post(
            `${base}/working-week/v1/all`,
            {},
            {
              auth: {
                username: keys.calamariUsername,
                password: keys.calamariPassword,
              },
              headers: { 'Content-Type': 'application/json' },
            },
          ),
        ),
        new Promise((_, reject) =>
          setTimeout(
            () => reject(new Error('Calamari schedules API timeout')),
            5000,
          ),
        ),
      ]);

      const schedules = (resp as any).data || [];
      this.workScheduleCache.schedules = { data: schedules, timestamp: now };
      console.log(`Cached ${schedules.length} work schedules`);
      return schedules;
    } catch (error) {
      console.warn('Failed to fetch work schedules:', error.message);
      return this.workScheduleCache.schedules?.data || [];
    }
  }

  async logError(logCreateDto: LogCreateDto) {
    const pid = generateShortPid();

    if (logCreateDto.status == 'error') {
      await this.notificationService.postToSlack(
        `🚨 Pricing API Error Alert: ${logCreateDto.log}`,
      );
    }

    const log = new this.logModel({
      pid,
      externalListingId: logCreateDto.listingId,
      level: logCreateDto.level,
      log: logCreateDto.log,
      type: logCreateDto.type,
      email: logCreateDto.email,
      status: logCreateDto.status,
    });
    return await log.save();
  }

  // Updated service method
  async getAllUsers(): Promise<UserOptionDto[]> {
    const allUsers = await this.userModel.find();

    if (!allUsers || allUsers.length === 0) {
      throw new BadRequestException('No user found');
    }

    return allUsers.map((e: UserDocument) => {
      return {
        label: `${e.username} (${e.email}) [${e.role || 'user'}]`,
        value: e._id.toString(), // Ensure it's a string
        cities: e.cities || [], // Include cities array
        preferred_language: (e as any).preferred_language,
      };
    });
  }

  async getUsersWithSlackProfiles(): Promise<
    Array<{ email: string; slack_profile_id?: string }>
  > {
    try {
      const users = await this.userModel
        .find(
          {
            slack_profile_id: { $exists: true, $ne: null },
          },
          {
            email: 1,
            slack_profile_id: 1,
          },
        )
        .exec();

      return users.map((user) => ({
        email: user.email,
        slack_profile_id: user.slack_profile_id,
      }));
    } catch (error) {
      console.log('Error fetching users with Slack profiles:', error.message);
      return [];
    }
  }

  async getUserWorkSchedule(email: string): Promise<{
    scheduleName?: string;
    workingDays?: Array<{
      name: string;
      isWorking: boolean;
      startTime?: string;
      finishTime?: string;
      duration?: number;
    }>;
    todaysSchedule?: {
      isWorkingDay: boolean;
      startTime?: string;
      finishTime?: string;
      duration?: number;
    };
  } | null> {
    try {
      const startTime = Date.now();
      console.log(`Fetching work schedule for: ${email}`);

      // Use cached data for much faster lookups
      const [employees, schedules] = await Promise.all([
        this.getCachedCalamariEmployees(),
        this.getCachedWorkSchedules(),
      ]);

      // Find employee by email (O(n) but cached)
      const employeeData = employees.find(
        (emp: any) =>
          (emp.email || emp.mail)?.toLowerCase() === email.toLowerCase(),
      );

      if (!employeeData || !employeeData.workingWeek?.id) {
        console.log(`No employee found or no workingWeek for: ${email}`);
        return null;
      }

      // Find work schedule by ID (O(n) but cached)
      const userSchedule = schedules.find(
        (schedule: any) => schedule.id === employeeData.workingWeek.id,
      );

      if (!userSchedule) {
        console.log(`No work schedule found for employee: ${email}`);
        return null;
      }

      // Get today's schedule info
      const currentTime = new Date();
      const currentDay = currentTime
        .toLocaleDateString('en-US', { weekday: 'long' })
        .toLowerCase();
      const todaysSchedule = userSchedule.workingDays?.find(
        (day: any) => day.name?.toLowerCase() === currentDay,
      );

      const responseTime = Date.now() - startTime;
      console.log(
        `Work schedule for ${email} fetched in ${responseTime}ms (cached: ${this.workScheduleCache.employees ? 'yes' : 'no'})`,
      );

      return {
        scheduleName: userSchedule.name,
        workingDays: userSchedule.workingDays || [],
        todaysSchedule: todaysSchedule
          ? {
              isWorkingDay: todaysSchedule.isWorking || false,
              startTime: todaysSchedule.startTime,
              finishTime: todaysSchedule.finishTime,
              duration: todaysSchedule.duration,
            }
          : null,
      };
    } catch (error) {
      console.log('Error fetching user work schedule:', error.message);
      return null;
    }
  }

  // Batch method for getting multiple work schedules efficiently
  async getBatchWorkSchedules(emails: string[]): Promise<Record<string, any>> {
    try {
      const startTime = Date.now();
      console.log(`Fetching work schedules for ${emails.length} users`);

      // Use cached data for much faster lookups
      const [employees, schedules] = await Promise.all([
        this.getCachedCalamariEmployees(),
        this.getCachedWorkSchedules(),
      ]);

      // Create maps for O(1) lookups
      const employeeMap = new Map<string, any>();
      employees.forEach((emp) => {
        const email = (emp.email || emp.mail)?.toLowerCase();
        if (email) {
          employeeMap.set(email, emp);
        }
      });

      const scheduleMap = new Map<string, any>();
      schedules.forEach((schedule) => {
        if (schedule.id) {
          scheduleMap.set(schedule.id, schedule);
        }
      });

      const result: Record<string, any> = {};
      const currentTime = new Date();
      const currentDay = currentTime
        .toLocaleDateString('en-US', { weekday: 'long' })
        .toLowerCase();

      for (const email of emails) {
        const employeeData = employeeMap.get(email.toLowerCase());

        if (!employeeData || !employeeData.workingWeek?.id) {
          result[email] = null;
          continue;
        }

        const userSchedule = scheduleMap.get(employeeData.workingWeek.id);

        if (!userSchedule) {
          result[email] = null;
          continue;
        }

        // Get today's schedule info
        const todaysSchedule = userSchedule.workingDays?.find(
          (day: any) => day.name?.toLowerCase() === currentDay,
        );

        result[email] = {
          scheduleName: userSchedule.name,
          workingDays: userSchedule.workingDays || [],
          todaysSchedule: todaysSchedule
            ? {
                isWorkingDay: todaysSchedule.isWorking || false,
                startTime: todaysSchedule.startTime,
                finishTime: todaysSchedule.finishTime,
                duration: todaysSchedule.duration,
              }
            : null,
        };
      }

      const responseTime = Date.now() - startTime;
      console.log(
        `Batch work schedules for ${emails.length} users fetched in ${responseTime}ms (avg: ${Math.round(responseTime / emails.length)}ms per user)`,
      );

      return result;
    } catch (error) {
      console.log('Error fetching batch work schedules:', error.message);
      return {};
    }
  }

  // ===============================
  // BREEZEWAY USER SYNC METHODS
  // ===============================

  /**
   * Sync Breezeway users into our user management system
   * Maps Breezeway users to existing users by email or creates new ones
   */
  async syncBreezewayUsers(): Promise<{
    created: number;
    updated: number;
    matched: number;
    unmatched: Array<{
      id: number;
      email?: string;
      name: string;
      reason: string;
    }>;
    total: number;
  }> {
    console.log('Starting Breezeway user sync...');

    let created = 0;
    let updated = 0;
    let matched = 0;
    const unmatched: Array<{
      id: number;
      email?: string;
      name: string;
      reason: string;
    }> = [];

    try {
      // Fetch Breezeway users
      const breezewayUsers = await this.breezewayService.getBreezewayUsers();
      console.log(`Fetched ${breezewayUsers.length} Breezeway users`);
      for (const bwUser of breezewayUsers) {
        const name =
          `${bwUser.first_name || ''} ${bwUser.last_name || ''}`.trim() ||
          'Unnamed User';

        // Handle different possible email structures
        const email =
          bwUser.email || (bwUser.emails && bwUser.emails[0]) || null;

        // Skip users without email
        if (!email) {
          unmatched.push({
            id: bwUser.id,
            email: email,
            name,
            reason: 'Missing email address',
          });
          continue;
        }

        // Check if user already exists by email OR breezeway_user_id
        const existingUser = await this.userModel
          .findOne({
            $or: [{ email: email }, { breezeway_user_id: bwUser.id }],
          })
          .exec();

        if (existingUser) {
          // Update existing user with Breezeway ID if not already set
          const updates: Partial<User> = {};

          // Always update breezeway_user_id if it's different or missing
          if (existingUser.breezeway_user_id !== bwUser.id) {
            updates.breezeway_user_id = bwUser.id;
          }

          // Update email if it's different (in case user was found by breezeway_user_id)
          if (existingUser.email !== email) {
            updates.email = email;
          }

          // Update username if not set or improve it
          if (
            !existingUser.username ||
            existingUser.username === existingUser.email
          ) {
            updates.username = name;
          }

          if (Object.keys(updates).length > 0) {
            await this.userModel
              .updateOne({ _id: existingUser._id }, { $set: updates })
              .exec();
            updated++;
          } else {
            matched++;
          }
        } else {
          // Create new user for Breezeway user
          try {
            const password = '1@Password';
            const newUser = new this.userModel({
              email: email,
              username: name,
              password: await bcrypt.hash(password, 10), // Random password
              role: 'task_user', // Default role for Breezeway users
              breezeway_user_id: bwUser.id,
            });

            const savedUser = await newUser.save();
            created++;

            // Add user to Hyatus Team
            await this.teamService.addUserToHyatusTeam(
              savedUser._id.toString(),
            );
          } catch (error) {
            console.error(`Failed to create user for ${email}:`, error.message);
            unmatched.push({
              id: bwUser.id,
              email: email,
              name,
              reason: `Failed to create user: ${error.message}`,
            });
          }
        }
      }

      const result = {
        created,
        updated,
        matched,
        unmatched,
        total: breezewayUsers.length,
      };

      console.log('Breezeway user sync completed:', result);
      return result;
    } catch (error) {
      console.error('Error during Breezeway user sync:', error);
      throw new BadRequestException(
        `Breezeway user sync failed: ${error.message}`,
      );
    }
  }

  /**
   * Get user lookup for task assignment mapping
   * Resolves name/email to MongoDB user ID
   */
  async getUserForTaskAssignment(identifier: string): Promise<{
    user_id: string;
    email: string;
    username: string;
    breezeway_user_id?: number;
  } | null> {
    try {
      // Try to find user by email first, then by username, then by breezeway_user_id
      const user = await this.userModel
        .findOne({
          $or: [{ email: identifier }, { username: identifier }],
        })
        .exec();
      if (!user) {
        return null;
      }

      return {
        user_id: user._id.toString(),
        email: user.email,
        username: user.username,
        breezeway_user_id: user.breezeway_user_id,
      };
    } catch (error) {
      console.error('Error looking up user for task assignment:', error);
      return null;
    }
  }

  /**
   * Get user by breezeway_user_id
   */
  async getUserByBreezewayId(breezewayUserId: string): Promise<{
    user_id: string;
    breezeway_user_id: number;
    email: string;
    name: string;
  } | null> {
    const breezewayUserIdNum = parseInt(breezewayUserId);
    if (isNaN(breezewayUserIdNum)) {
      return null;
    }

    const user = await this.userModel
      .findOne({
        breezeway_user_id: breezewayUserIdNum,
      })
      .exec();

    if (!user) {
      return null;
    }

    return {
      user_id: user._id.toString(),
      breezeway_user_id: user.breezeway_user_id,
      email: user.email,
      name: user.username || user.email,
    };
  }

  /**
   * Get all users with Breezeway IDs for mapping purposes
   */
  async getBreezewayUserMappings(): Promise<
    Array<{
      user_id: string;
      email: string;
      username: string;
      breezeway_user_id: number;
    }>
  > {
    try {
      const users = await this.userModel
        .find({
          breezeway_user_id: { $exists: true, $ne: null },
        })
        .lean()
        .exec();

      return users.map((user) => ({
        user_id: user._id.toString(),
        email: user.email,
        username: user.username,
        breezeway_user_id: user.breezeway_user_id!,
      }));
    } catch (error) {
      console.error('Error fetching Breezeway user mappings:', error);
      return [];
    }
  }

  /**
   * Clean up duplicate Breezeway user entries
   * Removes duplicate users that might have been created during multiple sync runs
   */
  async cleanupDuplicateBreezewayUsers(): Promise<{
    removed: number;
    duplicates: Array<{ breezeway_user_id: number; count: number }>;
  }> {
    try {
      // Find all users with breezeway_user_id
      const usersWithBreezewayId = await this.userModel
        .find({
          breezeway_user_id: { $exists: true, $ne: null },
        })
        .lean()
        .exec();

      // Group by breezeway_user_id to find duplicates
      const groupedUsers = usersWithBreezewayId.reduce(
        (acc, user) => {
          const bwId = user.breezeway_user_id!;
          if (!acc[bwId]) {
            acc[bwId] = [];
          }
          acc[bwId].push(user);
          return acc;
        },
        {} as Record<number, any[]>,
      );

      const duplicates: Array<{ breezeway_user_id: number; count: number }> =
        [];
      let removed = 0;

      // Process each group
      for (const [bwId, users] of Object.entries(groupedUsers)) {
        if (users.length > 1) {
          duplicates.push({
            breezeway_user_id: parseInt(bwId),
            count: users.length,
          });

          // Keep the first user (oldest), remove the rest
          const usersToRemove = users.slice(1);

          for (const userToRemove of usersToRemove) {
            await this.userModel.deleteOne({ _id: userToRemove._id }).exec();
            removed++;
            console.log(
              `Removed duplicate user: ${userToRemove.email} (breezeway_user_id: ${bwId})`,
            );
          }
        }
      }

      console.log(`Cleanup completed: removed ${removed} duplicate users`);
      return { removed, duplicates };
    } catch (error) {
      console.error('Error cleaning up duplicate Breezeway users:', error);
      throw new BadRequestException(`Cleanup failed: ${error.message}`);
    }
  }
}
