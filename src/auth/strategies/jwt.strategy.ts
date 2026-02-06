import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthService } from '../auth.service';
import { keys } from 'src/configs/keys';
import { Request } from 'express';
import { cookies } from 'src/configs/cookies';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(private authService: AuthService) {
    const { fromExtractors, fromAuthHeaderAsBearerToken } = ExtractJwt;

    function cookieExtractor(req: Request) {
      let token = null;
      if (req && req.cookies) {
        token = req.cookies[cookies.login];
      }
      return token;
    }

    super({
      jwtFromRequest: fromExtractors([
        cookieExtractor,
        fromAuthHeaderAsBearerToken(),
      ]),
      ignoreExpiration: true,
      secretOrKey: keys.jwtSecret,
      jwtCookieName: 'access_token',
    });
  }

  async validate(payload: any) {
    return {
      email: payload.sub,
      role: payload.role,
      id: payload.id,
      username: payload.username,
    };
  }
}
