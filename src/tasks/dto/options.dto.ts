import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNumber } from 'class-validator';

export class LinkIdOptionDto {
  @ApiProperty({
    description:
      'The link ID value (multiunit_id, building_name, city_name, reservation_id, or internal_name)',
  })
  @IsString()
  value: string;

  @ApiProperty({ description: 'Display label for the option' })
  @IsString()
  label: string;

  @ApiProperty({
    description:
      'Type of the link ID (reservation, multiunit, building, city, internal_name)',
  })
  @IsString()
  type: string;

  @ApiProperty({
    description: 'Additional context information',
    required: false,
  })
  @IsString()
  context?: string;
}

export class TaskParentOptionDto {
  @ApiProperty({ description: 'The task parent value' })
  @IsString()
  value: string;

  @ApiProperty({ description: 'Display label for the option' })
  @IsString()
  label: string;

  @ApiProperty({
    description: 'Description of the parent type',
    required: false,
  })
  @IsString()
  description?: string;
}

export class UserOptionDto {
  @ApiProperty({
    description: 'User ID (MongoDB ObjectId) - Use this for assigned_user_id',
    example: '507f1f77bcf86cd799439011',
  })
  @IsString()
  value: string;

  @ApiProperty({
    description: 'User ID (same as value) - User MongoDB ID',
    example: '507f1f77bcf86cd799439011',
  })
  @IsString()
  id: string;

  @ApiProperty({
    description: 'User display name (username or email)',
    example: 'John Doe',
  })
  @IsString()
  label: string;

  @ApiProperty({ description: 'User role', example: 'admin' })
  @IsString()
  role: string;

  @ApiProperty({
    description: 'User email',
    required: false,
    example: 'john.doe@example.com',
  })
  @IsString()
  email?: string;

  @ApiProperty({
    description: 'Breezeway user ID (if synced with Breezeway)',
    required: false,
    example: 'BW12345',
  })
  @IsString()
  breezeway_user_id?: string;
}

export class PriorityOptionDto {
  @ApiProperty({ description: 'Priority value' })
  @IsString()
  value: string;

  @ApiProperty({ description: 'Priority label for display' })
  @IsString()
  label: string;

  @ApiProperty({ description: 'Priority color code' })
  @IsString()
  color: string;

  @ApiProperty({ description: 'Priority icon' })
  @IsString()
  icon: string;

  @ApiProperty({ description: 'Number of tasks with this priority' })
  @IsNumber()
  count: number;
}

export class StatusOptionDto {
  @ApiProperty({ description: 'Status value' })
  @IsString()
  value: string;

  @ApiProperty({ description: 'Status label for display' })
  @IsString()
  label: string;

  @ApiProperty({ description: 'Status color code' })
  @IsString()
  color: string;

  @ApiProperty({ description: 'Number of tasks with this status' })
  @IsNumber()
  count: number;
}

export class CategoryOptionDto {
  @ApiProperty({ description: 'Category value' })
  @IsString()
  value: string;

  @ApiProperty({ description: 'Category label for display' })
  @IsString()
  label: string;

  @ApiProperty({ description: 'Number of tasks with this category' })
  @IsNumber()
  count: number;
}

export class TaskIdOptionDto {
  @ApiProperty({ description: 'Task ID value' })
  @IsString()
  value: string;

  @ApiProperty({ description: 'Task ID label for display' })
  @IsString()
  label: string;

  @ApiProperty({ description: 'Number of tasks with this task_id' })
  @IsNumber()
  count: number;
}

export class TagOptionDto {
  @ApiProperty({ description: 'Tag value' })
  @IsString()
  value: string;

  @ApiProperty({ description: 'Tag label for display' })
  @IsString()
  label: string;

  @ApiProperty({ description: 'Number of tasks with this tag' })
  @IsNumber()
  count: number;
}

export class SubcategoryOptionDto {
  @ApiProperty({ description: 'Subcategory value' })
  @IsString()
  value: string;

  @ApiProperty({ description: 'Subcategory label for display' })
  @IsString()
  label: string;

  @ApiProperty({ description: 'Number of tasks with this subcategory' })
  @IsNumber()
  count: number;
}

export class TaskOptionsResponseDto {
  @ApiProperty({
    description: 'Available link ID options',
    type: [LinkIdOptionDto],
  })
  linkIdOptions: LinkIdOptionDto[];

  @ApiProperty({
    description: 'Available task parent options',
    type: [TaskParentOptionDto],
  })
  taskParentOptions: TaskParentOptionDto[];

  @ApiProperty({
    description: 'Available user options (admins and supervisors)',
    type: [UserOptionDto],
  })
  userOptions: UserOptionDto[];

  @ApiProperty({
    description: 'Available priority options',
    type: [PriorityOptionDto],
  })
  priorityOptions: PriorityOptionDto[];

  @ApiProperty({
    description: 'Available status options',
    type: [StatusOptionDto],
  })
  statusOptions: StatusOptionDto[];

  @ApiProperty({
    description: 'Available category options',
    type: [CategoryOptionDto],
  })
  categoryOptions: CategoryOptionDto[];

  @ApiProperty({
    description: 'Available subcategory options',
    type: [SubcategoryOptionDto],
  })
  subcategoryOptions: SubcategoryOptionDto[];

  @ApiProperty({ description: 'Available tag options', type: [TagOptionDto] })
  tagOptions: TagOptionDto[];
}
