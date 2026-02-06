-- Migration: Create requirements templates tables
-- Description: Creates tables for requirements templates system with checklists and attachments
-- Date: 2024-09-28

-- Create requirements_templates table
CREATE TABLE IF NOT EXISTS `requirements_templates` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `name` varchar(255) NOT NULL,
  `description` text DEFAULT NULL,
  `category` enum('housekeeping','maintenance','guest_satisfaction','quick_alert','general') NOT NULL,
  `subcategory` varchar(100) DEFAULT NULL,
  `is_active` boolean DEFAULT true,
  `usage_count` int(11) NOT NULL DEFAULT 0,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `created_by` int(11) DEFAULT NULL,
  `updated_by` int(11) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_requirements_templates_category` (`category`),
  KEY `idx_requirements_templates_active` (`is_active`),
  KEY `idx_requirements_templates_name` (`name`),
  KEY `idx_requirements_templates_usage` (`usage_count`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Create requirement_sections table
CREATE TABLE IF NOT EXISTS `requirement_sections` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `requirements_template_id` int(11) NOT NULL,
  `name` varchar(255) NOT NULL,
  `description` text DEFAULT NULL,
  `order_index` int(11) NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_requirement_sections_template_id` (`requirements_template_id`),
  KEY `idx_requirement_sections_order` (`order_index`),
  FOREIGN KEY (`requirements_template_id`) REFERENCES `requirements_templates`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Create requirement_items table
CREATE TABLE IF NOT EXISTS `requirement_items` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `section_id` int(11) NOT NULL,
  `type` enum('checklist','photo','count','text','yes_no','rating') NOT NULL,
  `label` varchar(255) NOT NULL,
  `description` text DEFAULT NULL,
  `required` boolean DEFAULT false,
  `order_index` int(11) NOT NULL,
  `placeholder` varchar(255) DEFAULT NULL,
  `min_value` int(11) DEFAULT NULL,
  `max_value` int(11) DEFAULT NULL,
  `options` json DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_requirement_items_section_id` (`section_id`),
  KEY `idx_requirement_items_type` (`type`),
  KEY `idx_requirement_items_required` (`required`),
  KEY `idx_requirement_items_order` (`order_index`),
  FOREIGN KEY (`section_id`) REFERENCES `requirement_sections`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Create task_requirements table
CREATE TABLE IF NOT EXISTS `task_requirements` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `task_id` int(11) NOT NULL,
  `requirements_template_id` int(11) NOT NULL,
  `all_completed` boolean DEFAULT false,
  `completion_percentage` decimal(5,2) DEFAULT 0.00,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_task_requirements_task_id` (`task_id`),
  KEY `idx_task_requirements_task_id` (`task_id`),
  KEY `idx_task_requirements_template_id` (`requirements_template_id`),
  KEY `idx_task_requirements_completed` (`all_completed`),
  FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`requirements_template_id`) REFERENCES `requirements_templates`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Create requirement_fulfillments table
CREATE TABLE IF NOT EXISTS `requirement_fulfillments` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `task_requirements_id` int(11) NOT NULL,
  `requirement_item_id` int(11) NOT NULL,
  `value` json DEFAULT NULL,
  `attachment_urls` json DEFAULT NULL,
  `completed` boolean DEFAULT false,
  `completed_at` datetime DEFAULT NULL,
  `completed_by` varchar(255) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_fulfillments_task_req_item` (`task_requirements_id`, `requirement_item_id`),
  KEY `idx_requirement_fulfillments_task_req_id` (`task_requirements_id`),
  KEY `idx_requirement_fulfillments_item_id` (`requirement_item_id`),
  KEY `idx_requirement_fulfillments_completed` (`completed`),
  FOREIGN KEY (`task_requirements_id`) REFERENCES `task_requirements`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`requirement_item_id`) REFERENCES `requirement_items`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Insert sample requirements templates
INSERT INTO `requirements_templates` (
  `name`, `description`, `category`, `subcategory`, `is_active`, `created_by`
) VALUES 
(
  'Departure Clean Apartment', 
  'Complete checklist for apartment cleaning after guest departure',
  'housekeeping', 'cleaning', true, NULL
),
(
  'Maintenance Inspection', 
  'Standard maintenance inspection checklist',
  'maintenance', 'inspection', true, NULL
),
(
  'Guest Satisfaction Survey', 
  'Post-stay guest satisfaction requirements',
  'guest_satisfaction', 'survey', true, NULL
);

-- Insert sample sections for Departure Clean Apartment template
INSERT INTO `requirement_sections` (
  `requirements_template_id`, `name`, `description`, `order_index`
) VALUES 
(1, 'Before You Leave', 'Items to check before leaving the property', 0),
(1, 'Kitchen', 'Kitchen cleaning requirements', 1),
(1, 'Bathroom', 'Bathroom cleaning requirements', 2),
(1, 'Living Areas', 'Living room and bedroom cleaning', 3);

-- Insert sample requirement items
INSERT INTO `requirement_items` (
  `section_id`, `type`, `label`, `description`, `required`, `order_index`, `min_value`, `max_value`
) VALUES 
-- Before You Leave section
(1, 'count', 'How many key fobs?', 'Count the number of key fobs collected', true, 0, 0, 10),
(1, 'photo', 'Sofa bed linens', 'Photo of sofa bed with fresh linens', true, 1, NULL, NULL),
(1, 'checklist', 'All lights turned off', 'Verify all lights are turned off', true, 2, NULL, NULL),

-- Kitchen section
(2, 'photo', 'Kitchen counter', 'Photo of clean kitchen counter', true, 0, NULL, NULL),
(2, 'checklist', 'Dishwasher emptied', 'Dishwasher has been emptied and cleaned', true, 1, NULL, NULL),
(2, 'checklist', 'Refrigerator cleaned', 'Refrigerator interior cleaned', true, 2, NULL, NULL),

-- Bathroom section
(3, 'photo', 'Bathroom mirror', 'Photo of clean bathroom mirror', true, 0, NULL, NULL),
(3, 'checklist', 'Towels replaced', 'Fresh towels provided', true, 1, NULL, NULL),
(3, 'rating', 'Cleanliness rating', 'Rate overall bathroom cleanliness', false, 2, 1, 5),

-- Living Areas section
(4, 'photo', 'Living room overview', 'Wide shot of clean living room', true, 0, NULL, NULL),
(4, 'checklist', 'Vacuum completed', 'All carpets and rugs vacuumed', true, 1, NULL, NULL),
(4, 'text', 'Additional notes', 'Any additional observations or issues', false, 2, NULL, NULL);

-- Insert sample sections for Maintenance Inspection template
INSERT INTO `requirement_sections` (
  `requirements_template_id`, `name`, `description`, `order_index`
) VALUES 
(2, 'Safety Check', 'Safety equipment and systems inspection', 0),
(2, 'Utilities', 'Utility systems check', 1);

-- Insert sample requirement items for maintenance
INSERT INTO `requirement_items` (
  `section_id`, `type`, `label`, `description`, `required`, `order_index`, `min_value`, `max_value`
) VALUES 
-- Safety Check section
(5, 'checklist', 'Smoke detectors working', 'Test all smoke detectors', true, 0, NULL, NULL),
(5, 'photo', 'Fire extinguisher', 'Photo of fire extinguisher location and condition', true, 1, NULL, NULL),
(5, 'yes_no', 'Emergency exits clear', 'Are all emergency exits unobstructed?', true, 2, NULL, NULL),

-- Utilities section
(6, 'checklist', 'Water pressure adequate', 'Check water pressure in all faucets', true, 0, NULL, NULL),
(6, 'rating', 'HVAC performance', 'Rate heating/cooling system performance', true, 1, 1, 5),
(6, 'text', 'Utility issues found', 'Describe any utility issues discovered', false, 2, NULL, NULL);
