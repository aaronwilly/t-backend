// ===== USERS MODULE =====
import { Module, forwardRef } from '@nestjs/common';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { MongooseModule } from '@nestjs/mongoose';
import { ConfigModule } from '@nestjs/config';
import { HttpModule } from '@nestjs/axios';

// Import modules
import { NotificationsModule } from 'src/notifications/notifications.module';
import { ZendeskCitiesModule } from 'src/zendesk-cities/zendesk-cities.module';
import { TeamModule } from 'src/team/team.module';

// Schema imports
import { User, UserSchema } from './schemas/user.schema';
import { Log, LogSchema } from 'src/pms/schemas/logs.schema';
import { Listing, ListingSchema } from 'src/pms/schemas/listing.schema';
import { AuthModule } from 'src/auth/auth.module';
import { JwtModule } from '@nestjs/jwt';
import { keys } from 'src/configs/keys';

@Module({
  imports: [
    HttpModule.register({
      timeout: 5000,
      maxRedirects: 5,
    }),
    JwtModule.register({
      secret: keys.jwtSecret,
      signOptions: { expiresIn: '3d' },
    }),
    ConfigModule.forRoot(),
    MongooseModule.forFeature(
      [
        { name: User.name, schema: UserSchema },
        { name: Log.name, schema: LogSchema },
        { name: Listing.name, schema: ListingSchema },
      ],
      'listings',
    ),
    NotificationsModule,
    AuthModule,
    ZendeskCitiesModule,
    forwardRef(() => TeamModule),
  ],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
