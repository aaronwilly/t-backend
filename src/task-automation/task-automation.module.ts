import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TaskAutomationService } from './task-automation.service';
import { TaskAutomationController } from './task-automation.controller';
import {
  TaskAutomationRule,
  TaskAutomationLog,
} from './entities/task-automation-rule.entity';

@Module({
  imports: [TypeOrmModule.forFeature([TaskAutomationRule, TaskAutomationLog])],
  controllers: [TaskAutomationController],
  providers: [TaskAutomationService],
  exports: [TaskAutomationService],
})
export class TaskAutomationModule {}
