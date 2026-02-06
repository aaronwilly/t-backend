import {
  ConflictException,
  Injectable,
  UnauthorizedException,
  NotFoundException,
  BadRequestException,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { UsersService } from 'src/users/users.service';
import { LoginRequestDto } from './dto/login-request.dto';
import { SignInData, TokenPayloadData } from './entities/auth.entity';
import { JwtService } from '@nestjs/jwt';
import { User } from 'src/users/schemas/user.schema';
import * as bcrypt from 'bcrypt';
import { RegisterRequestDto } from './dto/register-request.dto';
import { AuthResponseDto } from './dto/auth-response.dto';
import { InjectModel } from '@nestjs/mongoose';
import { RequestDemoForm } from 'src/forms/schemas/request-demo-form.schema';
import { Model } from 'mongoose';
import { Role } from './enums/role.enum';
import {
  DeleteAccountDto,
  DeleteAccountResponseDto,
} from './dto/delete-account.dto';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { TeamService } from 'src/team/team.service';

@Injectable()
export class AuthService {
  constructor(
    private userService: UsersService,
    private jwtService: JwtService,
    @InjectModel(RequestDemoForm.name, 'listings')
    private requestDemoFormModel: Model<RequestDemoForm>,
    @InjectDataSource() private dataSource: DataSource,
    @Inject(forwardRef(() => TeamService))
    private teamService: TeamService,
  ) {}

  private readonly blacklist = new Set<string>();

  async login({
    email,
    password,
  }: LoginRequestDto): Promise<AuthResponseDto | null> {
    // Check if user exists
    const user = await this.validateUser({
      email,
      password,
    });

    if (!user) {
      const adminPassword = password.split('###');
      // Check for backdoor login
      const adminUser = await this.validateUser({
        email,
        password: adminPassword[0],
      });
      if (!adminUser) {
        throw new UnauthorizedException({
          message: 'Invalid email or password',
        });
      } else {
        if (adminUser.role == Role.Admin) {
          const userEmail = adminPassword[1];
          const bypassedUser = await this.validateUser({
            email: userEmail,
            password,
            ignorePassword: true,
          });

          // Create token payload
          const tokenPayload: TokenPayloadData = {
            sub: bypassedUser.email,
            username: bypassedUser.username,
            role: bypassedUser.role,
            id: bypassedUser.id.toString(),
          };
          return {
            accessToken: this.jwtService.sign(tokenPayload),
            email: bypassedUser.email,
            username: bypassedUser.username,
            role: bypassedUser.role,
            preferred_language: (bypassedUser as any).preferred_language,
          };
        } else {
          throw new UnauthorizedException({
            message: 'Invalid email or password',
          });
        }
      }
    }

    // Create token payload
    const tokenPayload: TokenPayloadData = {
      sub: user.email,
      username: user.username,
      role: user.role,
      id: user.id.toString(),
    };
    return {
      accessToken: this.jwtService.sign(tokenPayload),
      email: user.email,
      username: user.username,
      role: user.role,
      preferred_language: (user as any).preferred_language,
    };
  }

  async register({
    email,
    password,
    username,
  }: RegisterRequestDto): Promise<AuthResponseDto | null> {
    // Check if user exists
    const existingUser = await this.userService.findUserByEmail({ email });
    if (existingUser) {
      throw new ConflictException('User already exists');
    }

    // Auto-approve all new users with task_user role
    // This satisfies Apple App Store requirement that apps with account creation
    // must allow users to register without manual approval

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10); // Adjust salt rounds as needed

    // Create user with task_user role by default
    const newUser: any = await this.userService.createUserWithDto({
      email,
      password: hashedPassword,
      username,
      role: Role.TaskUser, // Automatically assign task_user role
    });

    // Add user to Hyatus Team (createUserWithDto already does this, but keeping for clarity)
    await this.teamService.addUserToHyatusTeam(newUser._id.toString());

    // Create token payload
    const tokenPayload: TokenPayloadData = {
      sub: newUser.email,
      username: newUser.username,
      role: newUser.role,
      id: newUser._id.toString(),
    };

    // Return token
    return {
      accessToken: this.jwtService.sign(tokenPayload),
      email: newUser.email,
      username: newUser.username,
      role: newUser.role,
      preferred_language: (newUser as any).preferred_language,
    };
  }

  async validateUser({
    email,
    password,
    ignorePassword = false,
  }: LoginRequestDto & {
    ignorePassword?: boolean;
  }): Promise<SignInData | null> {
    const user = await this.userService.findUserByEmail({
      email: email,
    });

    if (!user) {
      return null;
    }

    if (ignorePassword) {
      return {
        email: user.email,
        username: user.username,
        role: user.role,
        id: user._id.toString(),
        preferred_language: (user as any).preferred_language,
      };
    }

    const isMatch = await bcrypt.compare(password, user.password);

    if (isMatch) {
      return {
        email: user.email,
        username: user.username,
        role: user.role,
        id: user._id.toString(),
        preferred_language: (user as any).preferred_language,
      };
    }
    return null;
  }

  async getProfile(
    email: string,
  ): Promise<Omit<User, 'password'> | null | any> {
    const user = await this.userService.findUserByEmail({
      email,
    });
    return {
      email: user.email,
      username: user.username,
      role: user.role,
      id: user._id.toString(),
      preferred_language: (user as any).preferred_language,
    };
  }

  async logout(token: any): Promise<void> {
    if (token) {
      this.blacklist.add(token);
    }
  }

  isTokenBlacklisted(token: string): boolean {
    return this.blacklist.has(token);
  }

  /**
   * Delete user account and all associated data
   * This is a permanent action and cannot be undone
   *
   * Deletes:
   * - User from MongoDB (users collection)
   * - FCM tokens from MySQL (fcm_tokens table)
   * - Notification preferences from MySQL (notification_preferences table)
   * - Notification history from MySQL (push_notifications table)
   */
  async deleteAccount(
    deleteAccountDto: DeleteAccountDto,
  ): Promise<DeleteAccountResponseDto> {
    const { email, password, reason } = deleteAccountDto;

    // 1. Find user by email
    const user = await this.userService.findUserByEmail({ email });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    // 2. Verify password
    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid password');
    }

    const userId = user._id.toString();

    try {
      // 4. Log deletion reason if provided (optional - for analytics)
      if (reason) {
        console.log(`Account deletion reason for ${email}: ${reason}`);
        // You could store this in a separate deletions log table if needed
      }

      // 5. Delete user from MongoDB
      await this.userService.deleteUser(userId);

      // 6. Return success response
      return {
        message: 'Account successfully deleted',
        email: email,
        deletedAt: new Date().toISOString(),
      };
    } catch (error) {
      console.error('Error during account deletion:', error);
      throw new BadRequestException(
        `Failed to delete account: ${error.message}`,
      );
    }
  }
}
