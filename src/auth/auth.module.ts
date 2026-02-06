// ===== AUTH MODULE =====
import { forwardRef, Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { MongooseModule } from '@nestjs/mongoose';
import { ConfigModule } from '@nestjs/config';

import { keys } from 'src/configs/keys';
import { JwtStrategy } from './strategies/jwt.strategy';
import { LocalStrategy } from './strategies/local.strategy';

// Import modules
import { UsersModule } from 'src/users/users.module';
import { NotificationsModule } from 'src/notifications/notifications.module';
import { TeamModule } from 'src/team/team.module';

// Schema imports
import { User, UserSchema } from 'src/users/schemas/user.schema';
import {
  RequestDemoForm,
  RequestDemoFormSchema,
} from 'src/forms/schemas/request-demo-form.schema';
import { Log, LogSchema } from 'src/pms/schemas/logs.schema';
import { Listing, ListingSchema } from 'src/pms/schemas/listing.schema';

@Module({
  imports: [
    ConfigModule.forRoot(),
    forwardRef(() => UsersModule),
    forwardRef(() => TeamModule),
    JwtModule.register({
      secret: keys.jwtSecret,
      signOptions: { expiresIn: '30d' }, // 30 days session duration
    }),
    MongooseModule.forFeature(
      [
        { name: User.name, schema: UserSchema },
        { name: RequestDemoForm.name, schema: RequestDemoFormSchema },
        { name: Log.name, schema: LogSchema },
        { name: Listing.name, schema: ListingSchema },
      ],
      'listings',
    ),
    PassportModule,
    forwardRef(() => NotificationsModule),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, LocalStrategy],
  exports: [AuthService], // Export AuthService for other modules
})
export class AuthModule {}
