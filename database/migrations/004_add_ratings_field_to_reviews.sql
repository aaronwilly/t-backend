-- Add ratings field to reviews table
-- This field will store normalized ratings based on channel name

-- Step 1: Add the column
ALTER TABLE reviews 
ADD COLUMN ratings DECIMAL(3,1) NULL COMMENT 'Normalized ratings field - overall/2 for Booking.com, overall for others';

-- Step 2: Add index for better query performance
CREATE INDEX idx_reviews_ratings ON reviews(ratings);

-- Note: To populate the ratings field for existing records, 
-- use the API endpoint: POST /reviews/update-ratings
