-- Migration: Create tasks table
-- Description: Creates the tasks table with all required fields for task management
-- Date: 2024-01-01

CREATE TABLE IF NOT EXISTS `tasks_temp` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `task_id` varchar(255) DEFAULT NULL,
  `link_id` varchar(255) NOT NULL,
  `task_parent` enum('reservation','multiunit','building','city','internal_name') NOT NULL,
  `assigned_user_id` varchar(255) NOT NULL,
  `priority` enum('urgent','high','medium','low','watch') NOT NULL,
  `description` text NOT NULL,
  `status` enum('created','completed','voided','snoozed') NOT NULL DEFAULT 'created',
  `due_date` datetime NOT NULL,
  `start_date` datetime NOT NULL,
  `category` enum('housekeeping','maintenance','guest_satisfaction','quick_alert','general') NOT NULL,
  `order` int(11) DEFAULT 0,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_task_id` (`task_id`),
  KEY `idx_link_id` (`link_id`),
  KEY `idx_task_parent` (`task_parent`),
  KEY `idx_assigned_user_id` (`assigned_user_id`),
  KEY `idx_priority` (`priority`),
  KEY `idx_status` (`status`),
  KEY `idx_due_date` (`due_date`),
  KEY `idx_start_date` (`start_date`),
  KEY `idx_category` (`category`),
  KEY `idx_order` (`order`),
  KEY `idx_created_at` (`created_at`),
  KEY `idx_updated_at` (`updated_at`),
  KEY `idx_link_parent` (`link_id`, `task_parent`),
  KEY `idx_status_priority` (`status`, `priority`),
  KEY `idx_user_status` (`assigned_user_id`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Add some sample data for testing (optional)
-- INSERT INTO `tasks_temp` (
--   `task_id`, `link_id`, `task_parent`, `assigned_user_id`, `priority`, 
--   `description`, `status`, `due_date`, `start_date`, `category`
-- ) VALUES 
-- ('TASK-001', 'BLDG-123', 'building', 'admin-user-1', 'high', 
--  'Check HVAC system in building lobby', 'created', 
--  '2024-01-15 17:00:00', '2024-01-15 09:00:00', 'maintenance'),
-- ('TASK-002', 'RES-456', 'reservation', 'admin-user-2', 'urgent', 
--  'Guest complaint about room cleanliness', 'created', 
--  '2024-01-14 12:00:00', '2024-01-14 10:00:00', 'housekeeping');