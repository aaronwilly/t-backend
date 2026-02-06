import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { cookies } from 'src/configs/cookies';
import { keys } from 'src/configs/keys';

export const TokenEmail = createParamDecorator(
  (_: string, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const authorizationHeader = request.headers.authorization;
    const jwtToken = authorizationHeader?.split(' ')[1]; // Extract token from "Bearer <token>"
    const token = jwtToken || request.cookies[cookies.login];
    if (!token) {
      return null;
    }
    const jwtService = new JwtService({});
    let tokenData = null;
    try {
      tokenData = jwtService.verify(token, {
        secret: keys.jwtSecret,
      });
    } catch (e) {
      return null;
    }
    return tokenData; // Return the token
  },
);

export type tokenEmail = null | {
  sub: string;
  role: string;
};
