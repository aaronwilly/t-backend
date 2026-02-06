import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  Request,
} from '@nestjs/common';
import { TeamService } from './team.service';
import { CreateTeamDto } from './dto/create-team.dto';
import { UpdateTeamDto } from './dto/update-team.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { TeamResponseDto } from './dto/team-response.dto';

@ApiTags('teams')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('teams')
export class TeamController {
  constructor(private readonly teamService: TeamService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new team' })
  @ApiResponse({
    status: 201,
    description: 'The team has been successfully created.',
    type: TeamResponseDto,
  })
  create(@Request() req, @Body() createTeamDto: CreateTeamDto) {
    return this.teamService.create(req.user.userId, createTeamDto);
  }

  @Get()
  @ApiOperation({ summary: 'Get all teams for the current user' })
  @ApiResponse({
    status: 200,
    description: 'Returns all teams where the user is owner or member.',
    type: [TeamResponseDto],
  })
  findAll(@Request() req) {
    return this.teamService.findAll(req.user.userId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a team by ID' })
  @ApiResponse({
    status: 200,
    description: 'Returns the team if the user is owner or member.',
    type: TeamResponseDto,
  })
  findOne(@Param('id') id: string, @Request() req) {
    return this.teamService.findOne(id, req.user.userId);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a team' })
  @ApiResponse({
    status: 200,
    description: 'The team has been successfully updated.',
    type: TeamResponseDto,
  })
  update(
    @Param('id') id: string,
    @Request() req,
    @Body() updateTeamDto: UpdateTeamDto,
  ) {
    return this.teamService.update(id, req.user.userId, updateTeamDto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a team' })
  @ApiResponse({
    status: 200,
    description: 'The team has been successfully deleted.',
    type: TeamResponseDto,
  })
  remove(@Param('id') id: string, @Request() req) {
    return this.teamService.remove(id, req.user.userId);
  }

  @Post(':id/members/:memberId')
  @ApiOperation({ summary: 'Add a member to a team' })
  @ApiResponse({
    status: 200,
    description: 'The member has been successfully added to the team.',
    type: TeamResponseDto,
  })
  addMember(
    @Param('id') id: string,
    @Param('memberId') memberId: string,
    @Request() req,
  ) {
    return this.teamService.addMember(id, req.user.userId, memberId);
  }

  @Delete(':id/members/:memberId')
  @ApiOperation({ summary: 'Remove a member from a team' })
  @ApiResponse({
    status: 200,
    description: 'The member has been successfully removed from the team.',
    type: TeamResponseDto,
  })
  removeMember(
    @Param('id') id: string,
    @Param('memberId') memberId: string,
    @Request() req,
  ) {
    return this.teamService.removeMember(id, req.user.userId, memberId);
  }

  @Get(':id/api-keys')
  @ApiOperation({ summary: 'Get API keys of the team owner' })
  @ApiResponse({
    status: 200,
    description: 'Returns the API keys of the team owner.',
  })
  getTeamApiKeys(@Param('id') id: string, @Request() req) {
    return this.teamService.getTeamApiKeys(id, req.user.userId);
  }

  @Get('user/team')
  @ApiOperation({ summary: 'Get the team where the current user is a member' })
  @ApiResponse({
    status: 200,
    description: 'Returns the team where the user is a member.',
    type: TeamResponseDto,
  })
  getUserTeam(@Request() req) {
    return this.teamService.getUserTeam(req.user.userId);
  }

  @Get('user/owner-api-keys')
  @ApiOperation({
    summary: 'Get API keys of the team owner for the current user',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns the API keys of the team owner for the current user.',
  })
  getTeamOwnerApiKeys(@Request() req) {
    return this.teamService.getTeamOwnerApiKeys(req.user.userId);
  }
}
