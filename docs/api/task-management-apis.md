# Task Management API Documentation

This document outlines the comprehensive task management APIs that have been implemented to support enhanced task management with views, pages, subcategories, tags, and templates.

## Overview

The enhanced task management system provides:
- **Subcategory Management**: Manage subcategories directly within the tasks table (no separate entities)
- **Tag Management**: Manage tags as JSON arrays directly within the tasks table (no separate entities)
- **Task Templates**: Predefined task configurations for quick task creation
- **Task Views**: Filtered views of tasks with preset filters and sorting
- **Task Pages**: Grouping mechanism for organizing related views
- **Enhanced Options API**: Updated to include structured subcategory data from tasks

## API Endpoints

### Subcategory Management

#### Get All Subcategories
```http
GET /tasks/subcategories
Authorization: Bearer <token>
```
**Response**: Returns all unique subcategories found in tasks with their usage counts.

#### Update Subcategory
```http
PUT /tasks/subcategories
Authorization: Bearer <token>
Content-Type: application/json

{
  "oldName": "Parcel Pending",
  "newName": "Package Pending"
}
```
**Note**: Updates the subcategory name across ALL tasks that use the old name.

#### Delete Subcategory
```http
DELETE /tasks/subcategories
Authorization: Bearer <token>
Content-Type: application/json

{
  "name": "Parcel Pending"
}
```
**Note**: Sets the subcategory to NULL for all tasks that use this subcategory.

### Tag Management

#### Get All Tags
```http
GET /tasks/tags
Authorization: Bearer <token>
```
**Response**: Returns all unique tags found in tasks with their usage counts.

#### Update Tag
```http
PUT /tasks/tags
Authorization: Bearer <token>
Content-Type: application/json

{
  "oldName": "Urgent",
  "newName": "Critical"
}
```
**Note**: Updates the tag name across ALL tasks that contain the old tag in their tags array.

#### Delete Tag
```http
DELETE /tasks/tags
Authorization: Bearer <token>
Content-Type: application/json

{
  "name": "Urgent"
}
```
**Note**: Removes the tag from all tasks' tags arrays that contain it.

### Task Template Management

#### Create Task Template
```http
POST /tasks/templates
Authorization: Bearer <token>
Content-Type: application/json

{
  "name": "Parcel Pending Task",
  "description": "Template for creating parcel pending tasks",
  "task_parent": "internal_name",
  "priority": "medium",
  "category": "general",
  "subcategory": "Parcel Pending",
  "task_description_template": "Process parcel pending request for [PROPERTY/UNIT]",
  "task_name_template": "Parcel Pending - [PROPERTY/UNIT]",
  "default_tags": ["Parcel Pending"],
  "default_due_offset_hours": 24,
  "default_start_offset_hours": 0
}
```

#### Get All Task Templates
```http
GET /tasks/templates
Authorization: Bearer <token>
```

#### Get Task Template by ID
```http
GET /tasks/templates/{id}
Authorization: Bearer <token>
```

#### Update Task Template
```http
PUT /tasks/templates/{id}
Authorization: Bearer <token>
Content-Type: application/json

{
  "name": "Updated Template Name",
  "description": "Updated description",
  // ... other fields
}
```

#### Delete Task Template
```http
DELETE /tasks/templates/{id}
Authorization: Bearer <token>
```

#### Create Task from Template
```http
POST /tasks/templates/{id}/create-task
Authorization: Bearer <token>
Content-Type: application/json

{
  "link_id": "BLDG-123",
  "assigned_user_id": "user@example.com",
  "description": "Custom description override",
  // ... any other field overrides
}
```
**Note**: Template usage count is automatically incremented when tasks are created from templates.

### Task View Management

#### Create Task View
```http
POST /tasks/views
Authorization: Bearer <token>
Content-Type: application/json

{
  "name": "Parcel Pending View",
  "description": "Tasks for parcel pending operations",
  "filters": [
    {
      "field": "subcategory",
      "operator": "equals",
      "value": "Parcel Pending"
    },
    {
      "field": "status",
      "operator": "not_equals",
      "value": "completed"
    },
    {
      "field": "engagement_status",
      "operator": "equals",
      "value": "confirmed"
    }
  ],
  "default_sort_field": "created_at",
  "default_sort_order": "DESC",
  "page_id": 1
}
```

#### Get All Task Views
```http
GET /tasks/views
Authorization: Bearer <token>

# Optional: Filter by page
GET /tasks/views?page_id=1
Authorization: Bearer <token>
```

#### Get Task View by ID
```http
GET /tasks/views/{id}
Authorization: Bearer <token>
```

#### Update Task View
```http
PUT /tasks/views/{id}
Authorization: Bearer <token>
Content-Type: application/json

{
  "name": "Updated View Name",
  "filters": [
    // Updated filters
  ]
}
```

#### Delete Task View
```http
DELETE /tasks/views/{id}
Authorization: Bearer <token>
```

#### Get Tasks by View
```http
GET /tasks/views/{id}/tasks
Authorization: Bearer <token>

# With additional filters
GET /tasks/views/{id}/tasks?page=1&limit=10&priority=urgent
Authorization: Bearer <token>
```

### Task Page Management

#### Create Task Page
```http
POST /tasks/pages
Authorization: Bearer <token>
Content-Type: application/json

{
  "name": "Package Tracking",
  "description": "Package and parcel management tasks",
  "icon": "package",
  "color": "#FF6B35",
  "display_order": 2,
  "default_view_id": 1
}
```

#### Get All Task Pages
```http
GET /tasks/pages
Authorization: Bearer <token>
```

#### Get Task Page by ID
```http
GET /tasks/pages/{id}
Authorization: Bearer <token>

# Include associated views
GET /tasks/pages/{id}?include_views=true
Authorization: Bearer <token>
```

#### Update Task Page
```http
PUT /tasks/pages/{id}
Authorization: Bearer <token>
Content-Type: application/json

{
  "name": "Updated Page Name",
  "description": "Updated description",
  "display_order": 3
}
```

#### Delete Task Page
```http
DELETE /tasks/pages/{id}
Authorization: Bearer <token>
```
**Note**: Deletion is prevented if the page has associated views.

### Enhanced Options API

The existing options API has been enhanced to include structured subcategory data:

```http
GET /tasks/options/dropdown
Authorization: Bearer <token>
```

**Response includes**:
- `subcategoryOptions`: Array of objects with `value`, `label`, and `count` instead of simple strings
- All existing options (linkIdOptions, taskParentOptions, etc.)

## Predefined Views and Pages

The system comes with several predefined views and pages:

### Pages
1. **All Tasks** - Main tasks page showing all tasks
2. **Package Tracking** - Package and parcel management tasks  
3. **Building Maintenance** - Building maintenance and repair tasks

### Views
1. **Parcel Pending View** - `subcategory = "Parcel Pending"`, `status != "completed"`, `engagement_status = "confirmed"`
2. **Package Tracking View** - `subcategory = "Package Tracking"`, `status != "completed"`, `engagement_status = "confirmed"`
3. **All Packages View** - `subcategory IN ["Package Tracking", "Parcel Pending"]`, `engagement_status = "confirmed"`
4. **Building Maintenance View** - `category = "maintenance"`, `subcategory = "Building Maintenance"`, `engagement_status = "confirmed"`, `tags CONTAINS "Recommended to send to building"`

### Predefined Templates
1. **Parcel Pending Task** - For parcel pending operations
2. **Package Tracking Task** - For package tracking
3. **Building Maintenance Task** - For building maintenance with escalation tags
4. **HVAC Maintenance Task** - For HVAC system maintenance
5. **Emergency Response Task** - For emergency situations

## Filter Operators

The view system supports the following filter operators:
- `equals` - Exact match
- `not_equals` - Not equal to
- `contains` - Contains value (for tags and text fields)
- `in` - Value is in array
- `not_in` - Value is not in array

## Database Schema

### New Tables Created
- `task_subcategories` - Stores subcategory definitions
- `task_tags` - Stores tag definitions with colors
- `task_templates` - Stores task creation templates
- `task_pages` - Stores page definitions for grouping views
- `task_views` - Stores view definitions with filters

### Key Features
- **Cascade Updates**: Subcategory and tag name changes automatically update all related tasks
- **Usage Tracking**: Templates track usage count, tags and subcategories show task counts
- **Referential Integrity**: Foreign key constraints ensure data consistency
- **Flexible Filtering**: JSON-based filter storage allows complex view definitions

## Authentication & Authorization

- **Admin Role Required**: Create, update, delete operations for subcategories, tags, templates, views, and pages
- **TaskUser Role**: Can create tasks from templates and view all data
- **General Access**: All users can read subcategories, tags, templates, views, and pages

## Error Handling

The APIs include comprehensive error handling:
- **400 Bad Request**: Invalid data, duplicate names, or constraint violations
- **401 Unauthorized**: Missing or invalid authentication
- **403 Forbidden**: Insufficient permissions
- **404 Not Found**: Resource doesn't exist
- **Cascade Prevention**: Prevents deletion when resources are in use

This enhanced task management system provides a flexible foundation for organizing and filtering tasks while maintaining data integrity and providing powerful automation capabilities through templates and views.
