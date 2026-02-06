-- Migration: Add createdAt and updatedAt fields to message_template table
-- Date: 2025-01-15
-- Description: Adds timestamp fields to track when message templates are created and updated

ALTER TABLE message_template 
ADD COLUMN createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP 
COMMENT 'Timestamp when the message template was created';

ALTER TABLE message_template 
ADD COLUMN updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP 
COMMENT 'Timestamp when the message template was last updated';

-- Add indexes for better query performance
CREATE INDEX idx_message_template_created_at ON message_template(createdAt);
CREATE INDEX idx_message_template_updated_at ON message_template(updatedAt);
