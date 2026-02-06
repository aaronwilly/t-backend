import {
  Body,
  Controller,
  Get,
  Headers,
  HttpStatus,
  Post,
  Put,
  Patch,
  Delete,
  Param,
  UnauthorizedException,
  UseGuards,
  HttpException,
} from '@nestjs/common';
import { UsersService } from './users.service';
import { keys } from 'src/configs/keys';
import { LogCreateDto } from './dto/log-create.dto';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Role } from 'src/auth/enums/role.enum';
import { Roles } from 'src/auth/role/roles.decorator';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { UserOptionDto } from './dto/user-options.dto';
import { CreateAdminUserDto } from './dto/create-user.dto';
import {
  UpdateAdminUserDto,
  ChangeRoleDto,
  UpdateSlackEmailDto,
} from './dto/update-user.dto';
import { PreferredLanguageDto } from './dto/preferred-language.dto';
import {
  AssignCitiesDto,
  AssignCitiesResponseDto,
} from './dto/assign-cities.dto';
import { User } from './schemas/user.schema';
import { JwtSimplifiedGuard } from 'src/reservation-history/auth/jwt-simplified.guard';

@ApiTags('Users')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Log created successfully',
  })
  @Post('log')
  async createLog(
    @Headers('x-auth-key') authKey: string,
    @Body() logCreateDto: LogCreateDto,
  ) {
    if (!authKey || authKey !== keys.guestyFetchTokenKey) {
      throw new UnauthorizedException('Invalid authentication key');
    }
    try {
      const log = await this.usersService.logError(logCreateDto);
      return log;
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  // Updated controller method
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Fetched all users successfully',
    type: [UserOptionDto], // Use the proper DTO
  })
  // @Roles(Role.Admin)
  @Get('all-users')
  async getAllUsers(): Promise<UserOptionDto[]> {
    return this.usersService.getAllUsers();
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @ApiOperation({
    summary: 'Get supported languages for Preferred language dropdown',
    description:
      'Returns Google Translate supported languages localized to English. Uses a backend-only API key and caches results.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Supported languages fetched successfully',
    type: [PreferredLanguageDto],
  })
  // @Roles(Role.Admin)
  @Get('preferred-languages')
  async getPreferredLanguages(): Promise<PreferredLanguageDto[]> {
    return this.usersService.getPreferredLanguages('en');
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'User created successfully',
    type: User,
  })
  @ApiResponse({
    status: 409,
    description: 'User with this email already exists',
  })
  // @Roles(Role.Admin)
  @Post()
  async createUser(@Body() createUserDto: CreateAdminUserDto): Promise<User> {
    return this.usersService.createUserWithDto(createUserDto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'User fetched successfully',
    type: User,
  })
  @ApiResponse({ status: 404, description: 'User not found' })
  // @Roles(Role.Admin)
  @Get(':id')
  async getUserById(@Param('id') id: string): Promise<User> {
    return this.usersService.findUserById(id);
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'User updated successfully',
    type: User,
  })
  @ApiResponse({ status: 404, description: 'User not found' })
  @ApiResponse({ status: 400, description: 'Current password is incorrect' })
  // @Roles(Role.Admin)
  @Put(':id')
  async updateUser(
    @Param('id') id: string,
    @Body() updateUserDto: UpdateAdminUserDto,
  ): Promise<User> {
    return this.usersService.updateUser(id, updateUserDto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'User deleted successfully',
  })
  @ApiResponse({ status: 404, description: 'User not found' })
  // @Roles(Role.Admin)
  @Delete(':id')
  async deleteUser(@Param('id') id: string): Promise<{ message: string }> {
    await this.usersService.deleteUser(id);
    return { message: 'User deleted successfully' };
  }

  // @ApiBearerAuth()
  // @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Calamari sync completed',
  })
  // @Roles(Role.Admin)
  @Patch('sync/calamari')
  async syncCalamari(): Promise<{ created: number; updated: number }> {
    return this.usersService.syncCalamariUsers();
  }

  @ApiOperation({ summary: 'Get user work schedule from Calamari' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'User work schedule retrieved successfully',
  })
  @Get(':email/work-schedule')
  async getUserWorkSchedule(@Param('email') email: string) {
    return this.usersService.getUserWorkSchedule(email);
  }

  @ApiOperation({
    summary: 'Get work schedules for multiple users (batch)',
    description:
      'Efficiently fetch work schedules for multiple users at once using cached data',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Batch work schedules retrieved successfully',
  })
  @Post('work-schedules/batch')
  async getBatchWorkSchedules(@Body() body: { emails: string[] }) {
    if (!body.emails || !Array.isArray(body.emails)) {
      throw new HttpException(
        'Invalid request: emails array is required',
        HttpStatus.BAD_REQUEST,
      );
    }
    return this.usersService.getBatchWorkSchedules(body.emails);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiOperation({
    summary: 'Warm up work schedule cache',
    description:
      'Pre-populate the work schedule cache for faster subsequent requests',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Cache warmed successfully',
  })
  @Roles(Role.Admin)
  @Post('work-schedules/warm-cache')
  async warmWorkScheduleCache() {
    const startTime = Date.now();
    const employees = await this.usersService.getCachedCalamariEmployees();
    const schedules = await this.usersService.getCachedWorkSchedules();
    const warmTime = Date.now() - startTime;

    return {
      message: 'Cache warmed successfully',
      employees: employees.length,
      schedules: schedules.length,
      warmTime: `${warmTime}ms`,
    };
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiOperation({
    summary: 'Get users with Slack profile information',
    description:
      'Returns users with their primary email, slack_email, and slack_profile_id for admin management',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Users with Slack information retrieved successfully',
  })
  @Roles(Role.Admin)
  @Get('slack-profiles')
  async getUsersWithSlackInfo() {
    return this.usersService.getUsersWithSlackInfo();
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'User role changed successfully',
    type: User,
  })
  @ApiResponse({ status: 404, description: 'User not found' })
  // @Roles(Role.Admin)
  @Put(':id/role')
  async changeUserRole(
    @Param('id') id: string,
    @Body() changeRoleDto: ChangeRoleDto,
  ): Promise<User> {
    return this.usersService.changeUserRole(id, changeRoleDto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiOperation({
    summary: 'Update user Slack email',
    description:
      'Updates the alternative Slack email for a user when their Slack email differs from their primary email',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Slack email updated successfully',
    type: User,
  })
  @ApiResponse({ status: 404, description: 'User not found' })
  @Roles(Role.Admin)
  @Patch(':id/slack-email')
  async updateSlackEmail(
    @Param('id') id: string,
    @Body() updateSlackEmailDto: UpdateSlackEmailDto,
  ): Promise<User> {
    return this.usersService.updateSlackEmail(
      id,
      updateSlackEmailDto.slack_email,
    );
  }

  @ApiBearerAuth()
  @UseGuards(JwtSimplifiedGuard)
  @ApiOperation({
    summary: 'Assign cities to user',
    description:
      'Assigns cities to a user for city-level permissions. This restricts task_user role users to only see tasks and properties within their assigned cities.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Cities assigned successfully',
    type: AssignCitiesResponseDto,
  })
  @ApiResponse({ status: 404, description: 'User not found' })
  @ApiResponse({
    status: 400,
    description: 'Invalid cities data (empty array or non-string values)',
  })
  @Patch(':id/cities')
  async assignCities(
    @Param('id') id: string,
    @Body() assignCitiesDto: AssignCitiesDto,
  ): Promise<AssignCitiesResponseDto> {
    const updatedUser: any = await this.usersService.assignCities(
      id,
      assignCitiesDto.cities,
    );

    return {
      message: 'Cities assigned successfully',
      userId: updatedUser._id.toString(),
      cities: updatedUser.cities || [],
      assignedAt: new Date().toISOString(),
    };
  }

  // ===============================
  // BREEZEWAY USER SYNC ENDPOINTS
  // ===============================

  @Post('sync/breezeway')
  @UseGuards(JwtAuthGuard, RolesGuard)
  // @Roles(Role.Admin)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Sync Breezeway users into user management',
    description:
      'Fetches Breezeway users and upserts them into our user system by email. Maps breezeway_user_id for task assignment.',
  })
  @ApiResponse({
    status: 200,
    description: 'Sync completed successfully',
    schema: {
      type: 'object',
      properties: {
        created: { type: 'number', description: 'Number of new users created' },
        updated: {
          type: 'number',
          description: 'Number of existing users updated',
        },
        matched: {
          type: 'number',
          description: 'Number of users already up to date',
        },
        unmatched: {
          type: 'array',
          description: 'Users that could not be processed',
          items: {
            type: 'object',
            properties: {
              id: { type: 'number' },
              email: { type: 'string' },
              name: { type: 'string' },
              reason: { type: 'string' },
            },
          },
        },
        total: {
          type: 'number',
          description: 'Total Breezeway users processed',
        },
      },
    },
  })
  async syncBreezewayUsers() {
    return this.usersService.syncBreezewayUsers();
  }

  @Get('lookup/task-assignment/:identifier')
  @UseGuards(JwtAuthGuard, RolesGuard)
  // @Roles(Role.Admin)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Lookup user for task assignment',
    description:
      'Resolves email, username, or breezeway_user_id to MongoDB user ID for task assignment mapping',
  })
  @ApiResponse({
    status: 200,
    description: 'User found',
    schema: {
      type: 'object',
      properties: {
        user_id: { type: 'string', description: 'MongoDB user ID' },
        email: { type: 'string', description: 'User email' },
        username: { type: 'string', description: 'User display name' },
        breezeway_user_id: {
          type: 'number',
          description: 'Breezeway user ID if available',
        },
      },
    },
  })
  @ApiResponse({ status: 404, description: 'User not found' })
  async getUserForTaskAssignment(@Param('identifier') identifier: string) {
    const user = await this.usersService.getUserForTaskAssignment(identifier);
    if (!user) {
      throw new HttpException('User not found', HttpStatus.NOT_FOUND);
    }
    return user;
  }

  @Get('mappings/breezeway')
  @UseGuards(JwtAuthGuard, RolesGuard)
  // @Roles(Role.Admin)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get all Breezeway user mappings',
    description:
      'Returns all users with breezeway_user_id for migration and mapping purposes',
  })
  @ApiResponse({
    status: 200,
    description: 'Breezeway user mappings',
    schema: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          user_id: { type: 'string', description: 'MongoDB user ID' },
          email: { type: 'string', description: 'User email' },
          username: { type: 'string', description: 'User display name' },
          breezeway_user_id: {
            type: 'number',
            description: 'Breezeway user ID',
          },
        },
      },
    },
  })
  async getBreezewayUserMappings() {
    return this.usersService.getBreezewayUserMappings();
  }

  @Post('cleanup/breezeway-duplicates')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.Admin)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Clean up duplicate Breezeway users',
    description:
      'Removes duplicate users that were created during multiple sync runs. Keeps the oldest user for each breezeway_user_id.',
  })
  @ApiResponse({
    status: 200,
    description: 'Cleanup completed',
    schema: {
      type: 'object',
      properties: {
        removed: {
          type: 'number',
          description: 'Number of duplicate users removed',
        },
        duplicates: {
          type: 'array',
          description: 'List of duplicate breezeway_user_ids found',
          items: {
            type: 'object',
            properties: {
              breezeway_user_id: { type: 'number' },
              count: { type: 'number' },
            },
          },
        },
      },
    },
  })
  async cleanupDuplicateBreezewayUsers() {
    return this.usersService.cleanupDuplicateBreezewayUsers();
  }

  @Get('by-breezeway/:breezeway_user_id')
  @ApiOperation({ summary: 'Get user_id by breezeway_user_id' })
  @ApiParam({ name: 'breezeway_user_id', description: 'Breezeway user ID' })
  @ApiResponse({
    status: 200,
    description: 'User ID retrieved successfully, or null if not found',
    schema: {
      oneOf: [
        {
          type: 'object',
          properties: {
            user_id: { type: 'string' },
            breezeway_user_id: { type: 'number' },
            email: { type: 'string' },
            name: { type: 'string' },
          },
        },
        {
          type: 'null',
        },
      ],
    },
  })
  async getUserByBreezewayId(
    @Param('breezeway_user_id') breezewayUserId: string,
  ) {
    return this.usersService.getUserByBreezewayId(breezewayUserId);
  }
}
