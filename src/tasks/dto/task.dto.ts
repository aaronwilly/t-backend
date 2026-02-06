import {
  IsString,
  IsOptional,
  IsEnum,
  IsNumber,
  IsNotEmpty,
  IsBoolean,
  IsArray,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';
import {
  TaskParent,
  TaskPriority,
  TaskCategory,
  EngagementStatus,
} from '../entities/task.entity';

export class TaskDto {
  @ApiProperty({ description: 'Unique identifier for the task' })
  @IsNumber()
  id: number;

  @ApiProperty({
    description:
      'Link ID (multiunit_id, building_name, city_name, reservation_id, or internal_name)',
  })
  @IsString()
  @IsNotEmpty()
  link_id: string;

  @ApiProperty({ description: 'Parent task type', enum: TaskParent })
  @IsEnum(TaskParent)
  task_parent: TaskParent;

  @ApiProperty({ description: 'Assigned user ID' })
  @IsString()
  @IsNotEmpty()
  assigned_user_id: string;

  @ApiProperty({ description: 'Assigned user name (populated from user)', required: false })
  @IsString()
  @IsOptional()
  assigned_user_name?: string;

  @ApiProperty({ description: 'Task priority level', enum: TaskPriority })
  @IsEnum(TaskPriority)
  priority: TaskPriority;

  @ApiProperty({ description: 'Task description' })
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiProperty({
    description: 'Task status',
    enum: ['todo', 'pending', 'in_progress', 'under_review', 'completed'],
  })
  @IsString()
  status: string;

  @ApiProperty({
    description: 'Task engagement status',
    enum: EngagementStatus,
  })
  @IsEnum(EngagementStatus)
  engagement_status: EngagementStatus;

  @ApiProperty({ description: 'Task name/title', required: false })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiProperty({
    description: 'Snooze date - when task should auto-confirm',
    required: false,
  })
  @IsOptional()
  snooze_date?: Date;

  @ApiProperty({
    description: 'Whether task is auto-generated',
    default: false,
  })
  @IsOptional()
  auto_generated?: boolean;

  @ApiProperty({ description: 'Task due date' })
  due_date: Date;

  @ApiProperty({ description: 'Task start date' })
  start_date: Date;

  @ApiProperty({ description: 'Task category', enum: TaskCategory })
  @IsEnum(TaskCategory)
  category: TaskCategory;

  @ApiProperty({ description: 'Task subcategory', required: false })
  @IsString()
  @IsOptional()
  subcategory?: string;

  @ApiProperty({ description: 'Task order for sorting within boards' })
  @IsNumber()
  order: number;

  @ApiProperty({ description: 'Creation timestamp' })
  created_at: Date;

  @ApiProperty({ description: 'Last update timestamp' })
  updated_at: Date;

  @ApiProperty({
    description: 'Timestamp when embeddings were last calculated',
    required: false,
  })
  @IsOptional()
  embeddings_updated_at?: Date;

  @ApiProperty({ description: 'Task tags', type: [String], required: false })
  @Transform(({ value }) => {
    if (!value) return [];
    if (Array.isArray(value)) return value;
    if (typeof value === 'string')
      return value.split(',').map((tag) => tag.trim());
    return [];
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  tags?: string[];

  is_breezeway?: boolean;
  external_id?: string;

  @ApiProperty({
    description:
      'Array of attachment objects with url, filename, size, and contentType',
    required: false,
    type: 'array',
    items: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        filename: { type: 'string' },
        size: { type: 'number' },
        contentType: { type: 'string' },
      },
    },
  })
  @IsOptional()
  attachments?: Array<{
    url: string;
    filename: string;
    size: number;
    contentType: string;
  }>;

  @ApiProperty({
    description: 'Hide task if linked reservation status is not active',
    default: false,
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  hide_if_not_active?: boolean;
}

export class CreateTaskDto {
  @ApiProperty({
    description: 'Task ID for external reference (optional)',
    required: false,
    example: 'TASK-12345',
  })
  @IsString()
  @IsOptional()
  task_id?: string;

  @ApiProperty({
    description: 'Auto generated flag (optional, defaults to false)',
    required: false,
    example: false,
  })
  @Transform(({ value }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return value;
  })
  @IsBoolean()
  @IsOptional()
  auto_generated?: boolean;

  @ApiProperty({
    description: `Link ID - MUST BE A STRING (OPTIONAL - can be omitted for unassigned tasks):
    - For reservation: reservation_id (e.g., "12345" or "RES-001")
    - For multiunit: multiunit_id (e.g., "3970199")
    - For building: building_name (e.g., "The Eddy")
    - For city: city_name (e.g., "boston")
    - For internal_name: internal identifier (e.g., "BO1302T")
    - Omit this field for tasks not linked to any property/building (e.g., Breezeway tasks)
    
    ⚠️ IMPORTANT: Always use a STRING value, even if it looks like a number!
    ✅ Correct: "12345"
    ❌ Wrong: 12345`,
    required: false,
    example: '12345',
  })
  @IsString()
  @IsOptional()
  @Transform(({ value }) => (value ? String(value) : value)) // Auto-convert to string if provided
  link_id?: string;

  @ApiProperty({
    description: `Parent task type - determines what link_id refers to (OPTIONAL):
    - reservation: Task linked to a specific reservation
    - multiunit: Task linked to a multi-unit property
    - building: Task linked to a building
    - city: Task linked to a city
    - internal_name: Task with internal identifier
    - Omit this field for tasks not linked to any property/building (e.g., Breezeway tasks)
    
    💡 Use GET /tasks/options/dropdown to see available options`,
    enum: TaskParent,
    required: false,
    example: 'reservation',
  })
  @IsEnum(TaskParent)
  @IsOptional()
  task_parent?: TaskParent;

  @ApiProperty({
    description: `User ID who will be assigned this task (MongoDB user ID as string)
    
    💡 Use GET /tasks/options/dropdown to get list of available users with their IDs`,
    example: '507f1f77bcf86cd799439011',
  })
  @IsString()
  @IsOptional()
  assigned_user_id: string;

  @ApiProperty({
    description: `Task priority level:
    - urgent: Needs immediate attention
    - high: High priority
    - medium: Normal priority
    - low: Low priority
    - watch: Monitoring only
    
    💡 Use GET /tasks/options/dropdown to see all priority options`,
    enum: TaskPriority,
    example: 'high',
  })
  @IsEnum(TaskPriority)
  priority: TaskPriority;

  @ApiProperty({
    description: 'Detailed task description',
    example:
      'HVAC system in unit 205 needs immediate repair. Tenant reported loud noises and no cooling.',
  })
  @IsString()
  @IsOptional()
  description: string;

  @ApiProperty({
    description: 'Task due date (ISO 8601 format)',
    example: '2025-10-20T17:00:00Z',
  })
  @IsOptional()
  due_date: string;

  @ApiProperty({
    description: 'Task start date (ISO 8601 format)',
    example: '2025-10-15T09:00:00Z',
  })
  @IsOptional()
  start_date: string;

  @ApiProperty({
    description: `Task category:
    - housekeeping: Cleaning and maintenance tasks
    - maintenance: Repair and maintenance work
    - guest_satisfaction: Guest-related issues
    - quick_alert: Urgent alerts
    - general: General tasks
    
    💡 Use GET /tasks/options/dropdown to see all categories`,
    enum: TaskCategory,
    example: 'maintenance',
  })
  @IsEnum(TaskCategory)
  category: TaskCategory;

  @ApiProperty({
    description: `Task subcategory (optional) - More specific classification
    
    💡 Use GET /tasks/options/dropdown to see all subcategories`,
    required: false,
    example: 'HVAC',
  })
  @IsString()
  @IsOptional()
  subcategory?: string;

  @ApiProperty({
    description: 'Task name/title',
    required: false,
    example: 'Emergency HVAC Repair - Unit 205',
  })
  @IsString()
  @IsNotEmpty()
  name?: string;

  @ApiProperty({
    description: `Task engagement status:
    - confirmed: Task is confirmed
    - snoozed: Task is temporarily postponed
    - avoided: Task is avoided
    - unconfirmed: Task needs confirmation`,
    enum: EngagementStatus,
    required: false,
    example: 'confirmed',
  })
  @IsEnum(EngagementStatus)
  @IsOptional()
  engagement_status?: EngagementStatus;

  @ApiProperty({
    description: `Task tags (array of strings) - Use for categorization and filtering
    
    💡 Use GET /tasks/options/dropdown to see all tags`,
    type: [String],
    required: false,
    example: ['urgent', 'hvac', 'tenant-reported'],
  })
  @Transform(({ value }) => {
    if (!value) return [];
    if (Array.isArray(value)) return value;
    if (typeof value === 'string')
      return value.split(',').map((tag) => tag.trim());
    return [];
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  tags?: string[];

  @ApiProperty({
    description:
      'Array of attachment objects with url, filename, size, and contentType',
    required: false,
    type: 'array',
    items: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        filename: { type: 'string' },
        size: { type: 'number' },
        contentType: { type: 'string' },
      },
    },
  })
  @IsOptional()
  attachments?: Array<{
    url: string;
    filename: string;
    size: number;
    contentType: string;
  }>;

  @ApiProperty({
    description: `Requirements template ID to attach to this task (optional)
    
    💡 Use GET /api/requirements-templates to see available templates`,
    required: false,
    example: 1,
  })
  @IsNumber()
  @IsOptional()
  @Transform(({ value }) => (value ? parseInt(value, 10) : value))
  requirements_template_id?: number;

  @ApiProperty({
    description: `Hide task if linked reservation status is not active (optional, defaults to false)
    
    When TRUE and task_parent='reservation', the task will only be visible if the reservation status is 'active'.
    This is useful for tasks that should only appear when an inquiry becomes a reservation.`,
    required: false,
    example: false,
  })
  @Transform(({ value }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return value;
  })
  @IsBoolean()
  @IsOptional()
  hide_if_not_active?: boolean;
}

export class UpdateTaskDto {
  @ApiProperty({
    description: 'Task ID for external reference',
    required: false,
  })
  @IsString()
  @IsOptional()
  task_id?: string;

  @ApiProperty({
    description:
      'Link ID (multiunit_id, building_name, city_name, reservation_id, or internal_name)',
    required: false,
  })
  @IsString()
  @IsOptional()
  link_id?: string;

  @ApiProperty({
    description: 'Parent task type',
    enum: TaskParent,
    required: false,
  })
  @IsEnum(TaskParent)
  @IsOptional()
  task_parent?: TaskParent;

  @ApiProperty({ description: 'Assigned user ID', required: false })
  @IsString()
  @IsOptional()
  assigned_user_id?: string;

  @ApiProperty({
    description: 'Task priority level',
    enum: TaskPriority,
    required: false,
  })
  @IsEnum(TaskPriority)
  @IsOptional()
  priority?: TaskPriority;

  @ApiProperty({ description: 'Task description', required: false })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({
    description: 'Task status',
    enum: [
      'todo',
      'pending',
      'in_progress',
      'under_review',
      'completed',
      'done',
    ],
    required: false,
  })
  @IsString()
  @IsOptional()
  status?: string;

  @ApiProperty({
    description: 'Task engagement status',
    enum: EngagementStatus,
    required: false,
  })
  @IsEnum(EngagementStatus)
  @IsOptional()
  engagement_status?: EngagementStatus;

  @ApiProperty({ description: 'Task due date', required: false })
  @IsOptional()
  due_date?: string;

  @ApiProperty({ description: 'Task start date', required: false })
  @IsOptional()
  start_date?: string;

  @ApiProperty({
    description: 'Task category',
    enum: TaskCategory,
    required: false,
  })
  @IsEnum(TaskCategory)
  @IsOptional()
  category?: TaskCategory;

  @ApiProperty({ description: 'Task subcategory', required: false })
  @IsString()
  @IsOptional()
  subcategory?: string;

  @ApiProperty({ description: 'Task name/title', required: false })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiProperty({
    description: 'Snooze date - when task should auto-confirm',
    required: false,
  })
  @IsOptional()
  snooze_date?: string;

  @ApiProperty({
    description: 'Whether task is auto-generated',
    required: false,
  })
  @IsOptional()
  auto_generated?: boolean;

  @ApiProperty({
    description: 'Task order for sorting within boards',
    required: false,
  })
  @IsOptional()
  order?: number;

  @ApiProperty({ description: 'Task tags', type: [String], required: false })
  @Transform(({ value }) => {
    if (!value) return [];
    if (Array.isArray(value)) return value;
    if (typeof value === 'string')
      return value.split(',').map((tag) => tag.trim());
    return [];
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  tags?: string[];

  @ApiProperty({
    description:
      'Array of attachment objects with url, filename, size, and contentType',
    required: false,
    type: 'array',
    items: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        filename: { type: 'string' },
        size: { type: 'number' },
        contentType: { type: 'string' },
      },
    },
  })
  @IsOptional()
  attachments?: Array<{
    url: string;
    filename: string;
    size: number;
    contentType: string;
  }>;

  @ApiProperty({
    description: `Requirements template ID to attach to this task (optional)
    
    💡 Use GET /api/requirements-templates to see available templates`,
    required: false,
    example: 1,
  })
  @IsNumber()
  @IsOptional()
  @Transform(({ value }) => (value ? parseInt(value, 10) : value))
  requirements_template_id?: number;

  @ApiProperty({
    description: `Hide task if linked reservation status is not active (optional, defaults to false)
    
    When TRUE and task_parent='reservation', the task will only be visible if the reservation status is 'active'.
    This is useful for tasks that should only appear when an inquiry becomes a reservation.`,
    required: false,
    example: false,
  })
  @Transform(({ value }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return value;
  })
  @IsBoolean()
  @IsOptional()
  hide_if_not_active?: boolean;
}
