import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class JwtSimplifiedGuard extends AuthGuard('jwt') {
  constructor() {
    super();
  }
}
