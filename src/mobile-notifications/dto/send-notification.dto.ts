import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsOptional, IsObject, IsEnum } from 'class-validator';
import { NotificationType } from '../entities/notification.entity';

export class SendNotificationDto {
  @ApiProperty({
    description: 'User ID or array of user IDs to send notification to',
    example: '507f1f77bcf86cd799439011',
  })
  @IsString()
  userId: string | string[];

  @ApiProperty({
    description: 'Notification title',
    example: 'Task Assigned',
  })
  @IsString()
  title: string;

  @ApiProperty({
    description: 'Notification body/message',
    example: 'Pool Cleaning has been assigned to you',
  })
  @IsString()
  body: string;

  @ApiProperty({
    description: 'Notification type',
    enum: NotificationType,
    example: NotificationType.TASK_ASSIGNED,
  })
  @IsEnum(NotificationType)
  type: NotificationType;

  @ApiProperty({
    description: 'Additional data payload',
    required: false,
    example: { taskId: 'task-123', taskName: 'Pool Cleaning' },
  })
  @IsOptional()
  @IsObject()
  data?: Record<string, any>;
}
