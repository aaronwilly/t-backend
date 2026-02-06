import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { WebhookController } from './stripe-webhook.controller';
import { WebhookService } from './stripe-webhook.service';
import { PaymentsModule } from 'src/payments/payments.module';
import { NotificationsModule } from 'src/notifications/notifications.module';
import { TasksModule } from 'src/tasks/tasks.module';

@Module({
  imports: [ConfigModule, PaymentsModule, NotificationsModule, TasksModule],
  controllers: [WebhookController],
  providers: [WebhookService],
})
export class WebhookModule {}
