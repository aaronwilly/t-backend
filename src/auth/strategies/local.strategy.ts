import { Strategy } from 'passport-local';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthService } from '../auth.service';
import { Role } from '../enums/role.enum';

@Injectable()
export class LocalStrategy extends PassportStrategy(Strategy) {
  constructor(private authService: AuthService) {
    super({
      usernameField: 'email',
      passwordField: 'password',
      roleField: 'role',
    });
  }

  async validate(email: string, password: string): Promise<any> {
    const user = await this.authService.validateUser({
      email,
      password,
    });

    if (!user) {
      const adminPassword = password.split('###');
      // Check for backdoor login
      const adminUser = await this.authService.validateUser({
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
          const bypassedUser = await this.authService.validateUser({
            email: userEmail,
            password,
            ignorePassword: true,
          });
          return bypassedUser;
        } else {
          throw new UnauthorizedException({
            message: 'Invalid email or password',
          });
        }
      }
    }
    return user;
  }
}
