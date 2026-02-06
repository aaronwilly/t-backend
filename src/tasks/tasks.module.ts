import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MongooseModule } from '@nestjs/mongoose';
import { HttpModule } from '@nestjs/axios';
import { TasksController } from './tasks.controller';
import { TasksService } from './tasks.service';
import { Task } from './entities/task.entity';
import { TaskComment } from './entities/task-comment.entity';
import { User, UserSchema } from '../users/schemas/user.schema';
import { JwtService } from '@nestjs/jwt';
import { S3UploadService } from './services/s3-upload.service';
import { RequirementsTemplatesModule } from '../requirements-templates/requirements-templates.module';
import { MobileNotificationsModule } from '../mobile-notifications/mobile-notifications.module';

// Intelligence Center Entities
import { IntelligenceWorkflow } from './entities/intelligence-workflow.entity';
import { IntelligenceWorkflowStep } from './entities/intelligence-workflow-step.entity';
import { IntelligenceEventTrigger } from './entities/intelligence-event-trigger.entity';
import { IntelligenceTriggerCondition } from './entities/intelligence-trigger-condition.entity';
import { IntelligenceTriggerAction } from './entities/intelligence-trigger-action.entity';
import { IntelligenceExecution } from './entities/intelligence-execution.entity';
import { IntelligenceAIMetric } from './entities/intelligence-ai-metric.entity';

// Intelligence Center Services
import { IntelligenceWorkflowService } from './services/intelligence-workflow.service';
import { IntelligenceTriggerService } from './services/intelligence-trigger.service';
import { IntelligenceAIService } from './services/intelligence-ai.service';
import { IntelligenceEventService } from './services/intelligence-event.service';

// Checkout Cleaning Automation Services
import { CheckoutCleaningAutomationService } from './services/checkout-cleaning-automation.service';
import { CheckoutCleaningCompletionService } from './services/checkout-cleaning-completion.service';
import { CleaningWebhookController } from './controllers/cleaning-webhook.controller';

// Task Notification Services
import { TaskNotificationService } from './services/task-notification.service';
import { TaskNotificationsController } from './controllers/task-notifications.controller';

// Intelligence Center Controller
import { IntelligenceCenterController } from './controllers/intelligence-center.controller';

// Mobile Services & Controllers
import { MobileTasksController } from './mobile-tasks.controller';
import { MobileTasksService } from './mobile-tasks.service';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Task,
      TaskComment,
      // Intelligence Center Entities
      IntelligenceWorkflow,
      IntelligenceWorkflowStep,
      IntelligenceEventTrigger,
      IntelligenceTriggerCondition,
      IntelligenceTriggerAction,
      IntelligenceExecution,
      IntelligenceAIMetric,
    ]),
    MongooseModule.forFeature(
      [{ name: User.name, schema: UserSchema }],
      'listings',
    ),
    UsersModule,
    HttpModule,
    forwardRef(() => RequirementsTemplatesModule),
    MobileNotificationsModule,
  ],
  controllers: [
    TasksController,
    IntelligenceCenterController,
    MobileTasksController,
    CleaningWebhookController,
    TaskNotificationsController,
  ],
  providers: [
    TasksService,
    JwtService,
    S3UploadService,
    // Intelligence Center Services
    IntelligenceWorkflowService,
    IntelligenceTriggerService,
    IntelligenceAIService,
    IntelligenceEventService, // Event-driven automation
    // Checkout Cleaning Automation
    CheckoutCleaningAutomationService,
    CheckoutCleaningCompletionService,
    // Task Notifications
    TaskNotificationService,
    // Mobile Services
    MobileTasksService,
  ],
  exports: [
    TasksService,
    IntelligenceTriggerService,
    CheckoutCleaningAutomationService,
    TaskNotificationService,
  ],
})
export class TasksModule {}
