import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsEnum,
  IsArray,
  IsNotEmpty,
} from 'class-validator';

// Request DTOs
export class MobileTasksQueryDto {
  @ApiPropertyOptional({ description: 'Search in title and description' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'Filter by property ID' })
  @IsOptional()
  @IsString()
  propertyId?: string;

  @ApiPropertyOptional({ description: 'Filter by multiunit ID' })
  @IsOptional()
  @IsString()
  multiunitId?: string;

  @ApiPropertyOptional({
    description: 'Date filter',
    enum: ['today', 'tomorrow', 'this_week', 'next_week', 'overdue'],
  })
  @IsOptional()
  @IsEnum(['today', 'tomorrow', 'this_week', 'next_week', 'overdue'])
  dateFilter?: 'today' | 'tomorrow' | 'this_week' | 'next_week' | 'overdue';

  @ApiPropertyOptional({
    description: 'Task status',
    enum: ['to_do', 'in_progress', 'in_review', 'done'],
  })
  @IsOptional()
  @IsEnum(['to_do', 'in_progress', 'in_review', 'done'])
  status?: 'to_do' | 'in_progress' | 'in_review' | 'done';

  @ApiPropertyOptional({
    description: 'Task priority',
    enum: ['low', 'medium', 'high', 'urgent'],
  })
  @IsOptional()
  @IsEnum(['low', 'medium', 'high', 'urgent'])
  priority?: 'low' | 'medium' | 'high' | 'urgent';

  @ApiPropertyOptional({ description: 'Category ID' })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional({ description: 'Subcategory name' })
  @IsOptional()
  @IsString()
  subcategory?: string;
}

export class BulkUpdateStatusDto {
  @ApiProperty({ description: 'Array of task IDs to update', type: [String] })
  @IsArray()
  @IsNotEmpty()
  taskIds: string[];

  @ApiProperty({
    description: 'New status for all tasks',
    enum: ['to_do', 'in_progress', 'in_review', 'done'],
  })
  @IsEnum(['to_do', 'in_progress', 'in_review', 'done'])
  @IsNotEmpty()
  status: 'to_do' | 'in_progress' | 'in_review' | 'done';
}

export class BulkDeleteTasksDto {
  @ApiProperty({ description: 'Array of task IDs to delete', type: [String] })
  @IsArray()
  @IsNotEmpty()
  taskIds: string[];
}

// Response DTOs
export class MobileTaskDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  createdAt: string;

  @ApiProperty()
  title: string;

  @ApiProperty()
  description: string;

  @ApiProperty({
    enum: ['to_do', 'in_progress', 'in_review', 'done'],
  })
  status: string;

  @ApiProperty({
    enum: ['low', 'medium', 'high', 'urgent'],
  })
  priority: string;

  @ApiProperty()
  category: string;

  @ApiProperty()
  dueDate: string;

  @ApiProperty()
  propertyId: string;

  @ApiProperty()
  propertyName: string;

  @ApiProperty()
  propertyCode: string;

  @ApiProperty()
  assignee: {
    id: string;
    name: string;
    email: string;
  };

  @ApiProperty({ type: [String] })
  tags: string[];
}

export class MobileTasksResponseDto {
  @ApiProperty()
  success: boolean;

  @ApiProperty({ type: [MobileTaskDto] })
  data: MobileTaskDto[];
}

export class MobilePropertyDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  code: string;
}

export class MobileMultiunitDto {
  @ApiProperty({ description: 'Multiunit ID' })
  id: string;

  @ApiProperty({ description: 'Listing name with building and city' })
  name: string;

  @ApiProperty({ description: 'Multiunit ID (same as id)' })
  code: string;

  @ApiProperty({ description: 'City name' })
  city: string;

  @ApiProperty({ description: 'Building name', required: false })
  building?: string;
}

export class MobilePropertiesResponseDto {
  @ApiProperty()
  success: boolean;

  @ApiProperty({ type: [MobilePropertyDto] })
  data: MobilePropertyDto[];

  @ApiProperty({
    type: [MobileMultiunitDto],
    description: 'Active multiunits filtered by user city access',
  })
  multiunits: MobileMultiunitDto[];
}

export class MobileSubcategoryDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;
}

export class MobileCategoryDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ type: [MobileSubcategoryDto] })
  subcategories: MobileSubcategoryDto[];
}

export class MobileCategoriesResponseDto {
  @ApiProperty()
  success: boolean;

  @ApiProperty({ type: [MobileCategoryDto] })
  data: MobileCategoryDto[];
}

export class BulkOperationResponseDto {
  @ApiProperty()
  success: boolean;

  @ApiProperty()
  message: string;

  @ApiProperty()
  data: {
    updatedCount?: number;
    deletedCount?: number;
  };
}

export class MobileErrorResponseDto {
  @ApiProperty()
  success: boolean;

  @ApiProperty()
  error: {
    code: string;
    message: string;
  };
}
