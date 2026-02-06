-- Migration: Add include_past_pivot_time flag to auto_messages_backup
-- Date: 2025-11-10
-- Description: Adds boolean flag to control whether messages include times before the pivot point.

ALTER TABLE auto_messages_backup
ADD COLUMN include_past_pivot_time TINYINT(1) NOT NULL DEFAULT 0
COMMENT 'When true, include scheduling relative to times before the pivot point.';

