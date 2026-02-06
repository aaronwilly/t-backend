import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MobileNotificationsController } from './mobile-notifications.controller';
import { MobileNotificationsService } from './mobile-notifications.service';
import { FcmToken, PushNotification, NotificationPreference } from './entities';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      FcmToken,
      PushNotification,
      NotificationPreference,
    ]),
  ],
  controllers: [MobileNotificationsController],
  providers: [MobileNotificationsService],
  exports: [MobileNotificationsService],
})
export class MobileNotificationsModule {}
