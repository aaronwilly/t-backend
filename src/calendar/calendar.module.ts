// calendar.module.ts
import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CalendarService } from './calendar.service';
import { CalendarController } from './calendar.controller';
import { Calendar, CalendarSchema } from '../pms/schemas/calendar.schema';
import { AuthModule } from 'src/auth/auth.module';
import { UsersModule } from 'src/users/users.module';
import { Listing, ListingSchema } from 'src/pms/schemas/listing.schema';
import { PmsModule } from 'src/pms/pms.module';
import { NotificationsModule } from 'src/notifications/notifications.module';
import { MarketModule } from 'src/market/market.module';
import { Log, LogSchema } from 'src/pms/schemas/logs.schema';
import { HttpModule } from '@nestjs/axios';

@Module({
  imports: [
    HttpModule.register({
      timeout: 5000,
      maxRedirects: 5,
    }),
    MongooseModule.forFeature(
      [
        { name: Calendar.name, schema: CalendarSchema },
        { name: Listing.name, schema: ListingSchema },
        { name: Log.name, schema: LogSchema },
      ],
      'listings',
    ),
    forwardRef(() => AuthModule),
    forwardRef(() => UsersModule),
    forwardRef(() => PmsModule),
    forwardRef(() => NotificationsModule),
    forwardRef(() => MarketModule),
  ],
  controllers: [CalendarController],
  providers: [CalendarService],
  exports: [CalendarService],
})
export class CalendarModule {}
