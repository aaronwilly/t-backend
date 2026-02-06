-- Migration: Add multiunit_ids field to message_template table
-- Date: 2025-01-28
-- Description: Adds multiunit_ids field to store a list of multi-unit IDs (comma-separated or JSON array) for message templates

ALTER TABLE message_template
ADD COLUMN multiunit_ids TEXT NULL
COMMENT 'List of multi-unit IDs. Can be comma-separated string (e.g., "4020814,4020815") or JSON array string.';

-- Optional: Add index if you plan to filter or search by this field
-- CREATE INDEX idx_message_template_multiunit_ids ON message_template (multiunit_ids(255));
