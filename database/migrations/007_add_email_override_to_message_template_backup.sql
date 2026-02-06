-- Migration: Add email_override field to message_template table
-- Date: 2025-01-15
-- Description: Adds email_override boolean field to allow overriding email addresses for message templates

ALTER TABLE message_template 
ADD COLUMN email_override BOOLEAN DEFAULT FALSE 
COMMENT 'Email override flag for this message template. If true, messages will be sent to override email instead of guest email.';

-- Add index for better query performance
CREATE INDEX idx_message_template_email_override ON message_template(email_override);
