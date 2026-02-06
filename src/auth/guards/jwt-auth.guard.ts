import { AuthGuard } from '@nestjs/passport';
import {
  Injectable,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthService } from '../auth.service';
import { cookies } from 'src/configs/cookies';
import { JwtService } from '@nestjs/jwt';
import { keys } from 'src/configs/keys';
import { parse } from 'tldts'; // Use this library to parse domain correctly
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(
    private readonly authService: AuthService,
    private readonly jwtService: JwtService,
  ) {
    super();
  }
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();
    const authCookie = request.cookies[cookies.login];
    const bearerToken = request.headers.authorization?.split(' ')[1];

    // Check if token is present
    if (!authCookie && !bearerToken) {
      throw new UnauthorizedException('Auth token invalid');
    }

    // Check if token is expired
    try {
      this.jwtService.verify(authCookie || bearerToken, {
        secret: keys.jwtSecret,
      });
    } catch (e) {
      if (e.message === 'jwt expired' || e.message === 'invalid signature') {
        const rootDomain = parse(request.hostname)?.domain || request.hostname;
        response.clearCookie(cookies.login, {
          httpOnly: true,
          domain: rootDomain, // Use root domain
          secure: true,
          sameSite: 'none',
        });
        throw new UnauthorizedException(e.message);
      }
      throw new UnauthorizedException('Auth token expired');
    }

    if (this.authService.isTokenBlacklisted(bearerToken)) {
      throw new UnauthorizedException('Auth token expired');
    }
    return super.canActivate(context);
  }
}
