import {
  Controller,
  Post,
  Body,
  HttpCode,
  HttpStatus,
  Get,
  UseGuards,
  Request,
  UnauthorizedException,
  Res,
  Delete,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { LocalAuthGuard } from './guards/local-auth.guard';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

import {
  ApiBearerAuth,
  ApiResponse,
  PickType,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RegisterRequestDto } from './dto/register-request.dto';
import { AuthResponseDto } from './dto/auth-response.dto';
import { LoginRequestDto } from './dto/login-request.dto';
import { Response } from 'express';
// import { keys } from 'src/configs/keys';
import { JwtToken } from 'src/decorators/jwt.decorator';
import { cookies } from 'src/configs/cookies';
import { parse } from 'tldts'; // Use this library to parse domain correctly
import {
  DeleteAccountDto,
  DeleteAccountResponseDto,
} from './dto/delete-account.dto';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @HttpCode(HttpStatus.OK)
  @UseGuards(LocalAuthGuard)
  @Post('login')
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'User login successful',
    type: AuthResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'User login failed',
    type: AuthResponseDto,
  })
  async login(
    @Body() loginInputDto: LoginRequestDto,
    @Request() req,
    @Res() res: Response,
  ) {
    const login = await this.authService.login(loginInputDto);

    // Extract the root domain dynamically
    const rootDomain = parse(req.hostname)?.domain || req.hostname;

    // Set the cookie at the root domain
    res.cookie(cookies.login, login.accessToken, {
      httpOnly: true, // Prevent JavaScript access
      domain: rootDomain, // Use root domain
      secure: true, // Send cookie only over HTTPS
      sameSite: 'none', // Allow cross-origin requests
      maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days in milliseconds
    });

    return res.status(200).json(login);
  }

  @HttpCode(HttpStatus.CREATED)
  @Post('register')
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'User registration successful',
    type: AuthResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'User registration failed',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'User already exists',
  })
  async register(
    @Body() registerInputDto: RegisterRequestDto,
    @Request() req,
    @Res() res: Response,
  ) {
    const register = await this.authService.register(registerInputDto);

    // Extract the root domain dynamically
    const rootDomain = parse(req.hostname)?.domain || req.hostname;

    // Set the cookie at the root domain
    res.cookie(cookies.login, register.accessToken, {
      httpOnly: true,
      domain: rootDomain, // Use root domain
      secure: true,
      sameSite: 'none',
      maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days in milliseconds
    });

    return res.status(HttpStatus.CREATED).json(register);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('profile')
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'User profile retrieved successfully',
    type: PickType(AuthResponseDto, ['email', 'username', 'role']),
  })
  getProfile(
    @Request() request,
  ): Promise<Omit<LoginRequestDto, 'password'> | null> {
    return this.authService.getProfile(request.user.email);
  }

  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @Post('logout')
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'User logout successful',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized access',
  })
  async logout(
    @Request() req,
    @Res() res: Response,
    @JwtToken() token: string,
  ) {
    const cookieToken = req.cookies[cookies.login];

    if (!cookieToken && !token) {
      throw new UnauthorizedException('Token not provided');
    }

    // Blacklist or invalidate the token
    await this.authService.logout(cookieToken ? cookieToken : token);

    // Extract the root domain dynamically
    const rootDomain = parse(req.hostname)?.domain || req.hostname;

    // Clear the cookie at the root domain
    res.clearCookie(cookies.login, {
      httpOnly: true,
      domain: rootDomain, // Use root domain
      secure: true,
      sameSite: 'none',
    });

    return res.status(200).json({ message: 'Logout successful' });
  }

  @HttpCode(HttpStatus.OK)
  @Delete('delete-account')
  @ApiOperation({
    summary: 'Delete user account (Apple App Store Compliance)',
    description:
      'Permanently delete user account and all associated data. ' +
      'This action cannot be undone. Requires email and password verification. ' +
      'This endpoint is required for Apple App Store guideline 5.1.1(v) compliance.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Account successfully deleted',
    type: DeleteAccountResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Invalid password',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'User not found',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Failed to delete account',
  })
  async deleteAccount(
    @Body() deleteAccountDto: DeleteAccountDto,
    @Res() res: Response,
  ) {
    const result = await this.authService.deleteAccount(deleteAccountDto);

    // Extract the root domain dynamically
    const rootDomain = parse(res.req.hostname)?.domain || res.req.hostname;

    // Clear any existing cookies for this user
    res.clearCookie(cookies.login, {
      httpOnly: true,
      domain: rootDomain,
      secure: true,
      sameSite: 'none',
    });

    return res.status(HttpStatus.OK).json(result);
  }
}
