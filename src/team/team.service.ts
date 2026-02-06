import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Team, TeamDocument } from './schemas/team.schema';
import { User, UserDocument } from '../users/schemas/user.schema';
import { CreateTeamDto } from './dto/create-team.dto';
import { UpdateTeamDto } from './dto/update-team.dto';
import { ApiKey, ApiKeyDocument } from '../apikey/schemas/apikey.schema';

@Injectable()
export class TeamService {
  constructor(
    @InjectModel(Team.name, 'listings') private teamModel: Model<TeamDocument>,
    @InjectModel(User.name, 'listings') private userModel: Model<UserDocument>,
    @InjectModel(ApiKey.name, 'listings')
    private apiKeyModel: Model<ApiKeyDocument>,
  ) {}

  async create(
    userId: string,
    createTeamDto: CreateTeamDto,
  ): Promise<TeamDocument> {
    const owner = await this.userModel.findById(userId);
    if (!owner) {
      throw new NotFoundException('User not found');
    }

    // Validate members if provided
    if (createTeamDto.members && createTeamDto.members.length > 0) {
      const validMembers = await this.validateMembers(createTeamDto.members);
      createTeamDto.members = validMembers.map((member) => member.toString());
    }

    const team = new this.teamModel({
      ...createTeamDto,
      owner: owner._id,
      members: createTeamDto.members || [],
    });

    return team.save();
  }

  async findAll(userId: string): Promise<TeamDocument[]> {
    // Find teams where user is owner or member
    return this.teamModel
      .find({
        $or: [{ owner: userId }, { members: { $in: [userId] } }],
      })
      .populate('owner', 'username email role logo')
      .populate('members', 'username email role logo')
      .exec();
  }

  async findOne(id: string, userId: string): Promise<TeamDocument> {
    const team = await this.teamModel
      .findById(id)
      .populate('owner', 'username email role logo')
      .populate('members', 'username email role logo')
      .exec();

    if (!team) {
      throw new NotFoundException('Team not found');
    }

    // Check if user is owner or member
    const isOwner =
      team.owner &&
      (team.owner as any)._id &&
      (team.owner as any)._id.toString() === userId;
    const isMember =
      team.members &&
      team.members.some(
        (member) =>
          (member as any)._id && (member as any)._id.toString() === userId,
      );

    if (!isOwner && !isMember) {
      throw new ForbiddenException('You do not have access to this team');
    }

    return team;
  }

  async update(
    id: string,
    userId: string,
    updateTeamDto: UpdateTeamDto,
  ): Promise<TeamDocument> {
    const team = await this.teamModel.findById(id);
    if (!team) {
      throw new NotFoundException('Team not found');
    }

    // Only owner can update team
    if (team.owner.toString() !== userId) {
      throw new ForbiddenException('Only team owner can update team');
    }

    // Validate members if provided
    if (updateTeamDto.members && updateTeamDto.members.length > 0) {
      const validMembers = await this.validateMembers(updateTeamDto.members);
      updateTeamDto.members = validMembers.map((member) => member.toString());
    }

    return this.teamModel
      .findByIdAndUpdate(id, updateTeamDto, { new: true })
      .populate('owner', 'username email role logo')
      .populate('members', 'username email role logo')
      .exec();
  }

  async remove(id: string, userId: string): Promise<TeamDocument> {
    const team = await this.teamModel.findById(id);
    if (!team) {
      throw new NotFoundException('Team not found');
    }

    // Only owner can delete team
    if (team.owner.toString() !== userId) {
      throw new ForbiddenException('Only team owner can delete team');
    }

    return this.teamModel.findByIdAndDelete(id).exec();
  }

  async addMember(
    teamId: string,
    userId: string,
    memberId: string,
  ): Promise<TeamDocument> {
    const team = await this.teamModel.findById(teamId);
    if (!team) {
      throw new NotFoundException('Team not found');
    }

    // Only owner can add members
    if (team.owner.toString() !== userId) {
      throw new ForbiddenException('Only team owner can add members');
    }

    // Check if member exists
    const member = await this.userModel.findById(memberId);
    if (!member) {
      throw new NotFoundException('User not found');
    }

    // Check if member is already in team
    // Check if member is already in team by comparing string IDs
    if (
      team.members &&
      team.members.some(
        (member) =>
          (member as any)._id && (member as any)._id.toString() === memberId,
      )
    ) {
      throw new BadRequestException('User is already a member of this team');
    }

    // Add member to team
    if (!team.members) {
      team.members = [];
    }
    team.members.push(member as any);
    return team.save();
  }

  async removeMember(
    teamId: string,
    userId: string,
    memberId: string,
  ): Promise<TeamDocument> {
    const team = await this.teamModel.findById(teamId);
    if (!team) {
      throw new NotFoundException('Team not found');
    }

    // Only owner can remove members
    if (team.owner.toString() !== userId) {
      throw new ForbiddenException('Only team owner can remove members');
    }

    // Remove member from team
    team.members = team.members.filter(
      (member) => member.toString() !== memberId,
    );
    return team.save();
  }

  private async validateMembers(
    memberIds: string[],
  ): Promise<Types.ObjectId[]> {
    const validMembers: Types.ObjectId[] = [];

    for (const memberId of memberIds) {
      try {
        const id = new Types.ObjectId(memberId);
        const member = await this.userModel.findById(id);
        if (member) {
          validMembers.push(id);
        }
      } catch (error) {
        // Skip invalid IDs
      }
    }

    return validMembers;
  }

  async getTeamApiKeys(
    teamId: string,
    userId: string,
  ): Promise<ApiKeyDocument[]> {
    const team = await this.findOne(teamId, userId);

    // Get API keys of the team owner
    const ownerApiKeys = await this.apiKeyModel
      .find({ owner: (team.owner as any)._id })
      .exec();

    return ownerApiKeys;
  }

  async getUserTeam(userId: string): Promise<TeamDocument | null> {
    // Find a team where the user is a member (not owner)
    const team = await this.teamModel
      .findOne({
        members: { $in: [userId] },
      })
      .populate('owner', 'username email role logo')
      .exec();

    return team;
  }

  async getTeamOwnerApiKeys(userId: string): Promise<ApiKeyDocument[] | null> {
    // Find team where user is a member
    const team = await this.getUserTeam(userId);

    if (!team) {
      return null; // User is not a member of any team
    }

    // Get API keys of the team owner
    const ownerApiKeys = await this.apiKeyModel
      .find({ owner: (team.owner as any)._id })
      .exec();

    return ownerApiKeys;
  }

  /**
   * Find or create the "Hyatus Team" and return it
   * This team is used to group all users in the organization
   */
  async findOrCreateHyatusTeam(): Promise<TeamDocument> {
    const HYATUS_TEAM_NAME = 'Hyatus Team';

    // Try to find existing Hyatus Team
    let hyatusTeam = await this.teamModel
      .findOne({ name: HYATUS_TEAM_NAME })
      .exec();

    if (!hyatusTeam) {
      // Create a system admin user as owner if it doesn't exist
      let systemAdmin = await this.userModel
        .findOne({ email: 'admin@gptguest.com' })
        .exec();

      if (!systemAdmin) {
        // If no system admin exists, find any admin user
        systemAdmin = await this.userModel.findOne({ role: 'admin' }).exec();

        if (!systemAdmin) {
          throw new Error(
            'No admin user found to create Hyatus Team. Please create an admin user first.',
          );
        }
      }

      // Create the Hyatus Team
      hyatusTeam = new this.teamModel({
        name: HYATUS_TEAM_NAME,
        description: 'Default team for all Hyatus users',
        owner: systemAdmin._id,
        members: [],
      });

      await hyatusTeam.save();
      console.log(`✅ Created Hyatus Team with owner: ${systemAdmin.email}`);
    }

    return hyatusTeam;
  }

  /**
   * Add a user to the Hyatus Team automatically
   * This is called whenever a new user is created
   * @param userId The MongoDB user ID to add
   */
  async addUserToHyatusTeam(userId: string): Promise<void> {
    try {
      const hyatusTeam = await this.findOrCreateHyatusTeam();

      // Check if user is already a member
      const isAlreadyMember = hyatusTeam.members.some(
        (member) => member.toString() === userId,
      );

      if (!isAlreadyMember) {
        hyatusTeam.members.push(userId as any);
        await hyatusTeam.save();
        console.log(`✅ Added user ${userId} to Hyatus Team`);
      }
    } catch (error) {
      console.error(
        `Failed to add user ${userId} to Hyatus Team:`,
        error.message,
      );
      // Don't throw error - we don't want user creation to fail if team addition fails
    }
  }

  /**
   * Add multiple users to the Hyatus Team in bulk
   * Used for migrating existing users
   * @param userIds Array of MongoDB user IDs
   */
  async addUsersToHyatusTeamBulk(userIds: string[]): Promise<{
    added: number;
    alreadyMembers: number;
    failed: number;
  }> {
    let added = 0;
    let alreadyMembers = 0;
    let failed = 0;

    try {
      const hyatusTeam = await this.findOrCreateHyatusTeam();

      for (const userId of userIds) {
        try {
          // Check if user is already a member
          const isAlreadyMember = hyatusTeam.members.some(
            (member) => member.toString() === userId,
          );

          if (isAlreadyMember) {
            alreadyMembers++;
          } else {
            hyatusTeam.members.push(userId as any);
            added++;
          }
        } catch (error) {
          console.error(`Failed to add user ${userId}:`, error.message);
          failed++;
        }
      }

      await hyatusTeam.save();
      console.log(
        `✅ Bulk add complete: ${added} added, ${alreadyMembers} already members, ${failed} failed`,
      );

      return { added, alreadyMembers, failed };
    } catch (error) {
      console.error('Failed to bulk add users to Hyatus Team:', error.message);
      throw error;
    }
  }
}
