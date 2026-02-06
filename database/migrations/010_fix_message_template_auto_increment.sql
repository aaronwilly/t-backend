-- Migration: Fix AUTO_INCREMENT for message_template table
-- Date: 2025-11-03
-- Description: Ensures the id column has AUTO_INCREMENT enabled for message_template table

-- Modify the id column to have AUTO_INCREMENT
ALTER TABLE message_template 
MODIFY COLUMN id INT(11) NOT NULL AUTO_INCREMENT;

-- Set AUTO_INCREMENT to the next available ID (if table has records)
-- This ensures new inserts start from the correct value
SET @max_id = (SELECT IFNULL(MAX(id), 0) FROM message_template);
SET @sql = CONCAT('ALTER TABLE message_template AUTO_INCREMENT = ', @max_id + 1);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

