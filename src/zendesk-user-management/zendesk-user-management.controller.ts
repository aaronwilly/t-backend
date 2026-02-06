import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtSimplifiedGuard } from 'src/reservation-history/auth/jwt-simplified.guard';
import {
  CreateUserDto,
  FindUsersDto,
  UserDetailsDto,
  UsersResponseDto,
  FindContactsDto,
} from './dto';
import { ZendeskUserManagementService } from './zendesk-user-management.service';

@ApiTags('Zendesk User Management')
@ApiBearerAuth()
@UseGuards(JwtSimplifiedGuard)
@Controller('zendesk-user-management')
export class ZendeskUserManagementController {
  constructor(private readonly service: ZendeskUserManagementService) {}

  @Get('users')
  @ApiOperation({ summary: 'Get paginated users' })
  @ApiResponse({
    status: 200,
    description: 'Paginated users array',
    type: UsersResponseDto,
  })
  async getUsers(@Query() query: FindUsersDto): Promise<UsersResponseDto> {
    return this.service.getUsers(query);
  }

  @Get('users/:id')
  @ApiOperation({ summary: 'Get user details with reservations' })
  @ApiResponse({
    status: 200,
    description: 'User details with reservations',
    type: UserDetailsDto,
  })
  async getUserDetails(@Param('id') id: string): Promise<UserDetailsDto> {
    return this.service.getUserDetails(id);
  }

  @Post('users')
  @ApiOperation({
    summary: 'Create a new user row in users table and link contacts',
  })
  @ApiResponse({
    status: 201,
    description: 'Created user summary',
    type: UserDetailsDto,
  })
  async createUser(@Body() body: CreateUserDto): Promise<UserDetailsDto> {
    return this.service.createUser(body);
  }

  @Get('contacts/options')
  @ApiOperation({ summary: 'Get contact_info options for linking' })
  @ApiResponse({ status: 200, description: 'Array of contact options' })
  async getContactOptions(@Query() query: FindContactsDto): Promise<any[]> {
    return this.service.getContactOptions(query);
  }

  @Post('users/:id/contacts/:contactId')
  @ApiOperation({ summary: 'Link a contact_info ID to a user' })
  @ApiResponse({
    status: 200,
    description: 'Updated user details',
    type: UserDetailsDto,
  })
  async linkContact(
    @Param('id') id: string,
    @Param('contactId') contactId: string,
  ): Promise<UserDetailsDto> {
    return this.service.linkContact(id, Number(contactId));
  }
}
