-- Migration: Create task management tables
-- Description: Creates tables for templates, views, and pages (subcategories and tags are managed within tasks table)
-- Date: 2024-01-15

-- Create task_templates table
CREATE TABLE IF NOT EXISTS `task_templates` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `name` varchar(255) NOT NULL,
  `description` text DEFAULT NULL,
  `task_parent` enum('reservation','multiunit','building','city','internal_name') DEFAULT NULL,
  `priority` enum('urgent','high','medium','low','watch') DEFAULT NULL,
  `category` enum('housekeeping','maintenance','guest_satisfaction','quick_alert','general') DEFAULT NULL,
  `subcategory` varchar(255) DEFAULT NULL,
  `task_description_template` text DEFAULT NULL,
  `task_name_template` varchar(255) DEFAULT NULL,
  `default_tags` json DEFAULT NULL,
  `default_due_offset_hours` int(11) DEFAULT NULL,
  `default_start_offset_hours` int(11) DEFAULT NULL,
  `usage_count` int(11) NOT NULL DEFAULT 0,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_template_name` (`name`),
  KEY `idx_template_usage` (`usage_count`),
  KEY `idx_template_category` (`category`),
  KEY `idx_template_subcategory` (`subcategory`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Create task_pages table
CREATE TABLE IF NOT EXISTS `task_pages` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `name` varchar(255) NOT NULL,
  `description` text DEFAULT NULL,
  `icon` varchar(100) DEFAULT NULL,
  `color` varchar(7) DEFAULT NULL,
  `default_view_id` int(11) DEFAULT NULL,
  `display_order` int(11) NOT NULL DEFAULT 0,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_page_name` (`name`),
  KEY `idx_page_order` (`display_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Create task_views table
CREATE TABLE IF NOT EXISTS `task_views` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `name` varchar(255) NOT NULL,
  `description` text DEFAULT NULL,
  `filters` json NOT NULL,
  `default_sort_field` varchar(100) DEFAULT NULL,
  `default_sort_order` enum('ASC','DESC') DEFAULT NULL,
  `page_id` int(11) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_view_name` (`name`),
  KEY `idx_view_page` (`page_id`),
  FOREIGN KEY (`page_id`) REFERENCES `task_pages`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Add foreign key constraint for default_view_id in task_pages
ALTER TABLE `task_pages` 
ADD CONSTRAINT `fk_page_default_view` 
FOREIGN KEY (`default_view_id`) REFERENCES `task_views`(`id`) ON DELETE SET NULL;

-- Note: Subcategories and tags are managed directly in the tasks table
-- No separate tables needed as they are stored as strings/JSON arrays in tasks

-- Insert default task pages
INSERT INTO `task_pages` (`name`, `description`, `icon`, `color`, `display_order`) VALUES 
('All Tasks', 'Main tasks page showing all tasks', 'list', '#333333', 1),
('Package Tracking', 'Package and parcel management tasks', 'package', '#FF6B35', 2),
('Building Maintenance', 'Building maintenance and repair tasks', 'wrench', '#4ECDC4', 3);

-- Insert default task views
INSERT INTO `task_views` (`name`, `description`, `filters`, `default_sort_field`, `default_sort_order`, `page_id`) VALUES 
('Parcel Pending View', 'Tasks for parcel pending operations', 
 '[{"field":"subcategory","operator":"equals","value":"Parcel Pending"},{"field":"status","operator":"not_equals","value":"completed"},{"field":"engagement_status","operator":"equals","value":"confirmed"}]', 
 'created_at', 'DESC', 2),
('Package Tracking View', 'Tasks for package tracking', 
 '[{"field":"subcategory","operator":"equals","value":"Package Tracking"},{"field":"status","operator":"not_equals","value":"completed"},{"field":"engagement_status","operator":"equals","value":"confirmed"}]', 
 'created_at', 'DESC', 2),
('All Packages View', 'All package related tasks', 
 '[{"field":"subcategory","operator":"in","value":["Package Tracking","Parcel Pending"]},{"field":"engagement_status","operator":"equals","value":"confirmed"}]', 
 'created_at', 'DESC', 2),
('Building Maintenance View', 'Building maintenance tasks with recommended escalation', 
 '[{"field":"category","operator":"equals","value":"maintenance"},{"field":"subcategory","operator":"equals","value":"Building Maintenance"},{"field":"engagement_status","operator":"equals","value":"confirmed"},{"field":"tags","operator":"contains","value":"Recommended to send to building"}]', 
 'priority', 'ASC', 3);

-- Update task_pages to set default_view_id
UPDATE `task_pages` SET `default_view_id` = 1 WHERE `name` = 'Package Tracking';
UPDATE `task_pages` SET `default_view_id` = 4 WHERE `name` = 'Building Maintenance';

-- Insert some default task templates
INSERT INTO `task_templates` (
  `name`, `description`, `task_parent`, `priority`, `category`, `subcategory`,
  `task_description_template`, `task_name_template`, `default_tags`,
  `default_due_offset_hours`, `default_start_offset_hours`
) VALUES 
(
  'Parcel Pending Task', 
  'Template for creating parcel pending tasks',
  'internal_name', 'medium', 'general', 'Parcel Pending',
  'Process parcel pending request for [PROPERTY/UNIT]',
  'Parcel Pending - [PROPERTY/UNIT]',
  '["Parcel Pending"]',
  24, 0
),
(
  'Package Tracking Task', 
  'Template for package tracking tasks',
  'internal_name', 'medium', 'general', 'Package Tracking',
  'Track package delivery for [PROPERTY/UNIT] - Tracking: [TRACKING_NUMBER]',
  'Package Tracking - [PROPERTY/UNIT]',
  '["Package Tracking"]',
  48, 0
),
(
  'Building Maintenance Task', 
  'Template for building maintenance tasks',
  'building', 'high', 'maintenance', 'Building Maintenance',
  'Building maintenance required: [DESCRIPTION]',
  'Building Maintenance - [ISSUE_TYPE]',
  '["Maintenance Required", "Recommended to send to building"]',
  72, 0
),
(
  'HVAC Maintenance Task', 
  'Template for HVAC maintenance tasks',
  'building', 'high', 'maintenance', 'HVAC',
  'HVAC system maintenance required: [DESCRIPTION]',
  'HVAC Maintenance - [SYSTEM_TYPE]',
  '["Maintenance Required", "Safety Critical"]',
  48, 0
),
(
  'Emergency Response Task', 
  'Template for emergency response tasks',
  'internal_name', 'urgent', 'quick_alert', 'Emergency',
  'Emergency response required: [EMERGENCY_TYPE] at [LOCATION]',
  'EMERGENCY - [EMERGENCY_TYPE]',
  '["Urgent", "Safety Critical"]',
  1, 0
);
