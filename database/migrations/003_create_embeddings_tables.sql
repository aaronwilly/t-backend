-- Create embeddings table for comprehensive feedback analysis
-- This migration creates a single table to store comprehensive embeddings combining all text feedback

-- Add updated_at field to feedback table for change detection
ALTER TABLE feedback 
ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;

-- Table for storing comprehensive feedback embeddings with all text combined
CREATE TABLE IF NOT EXISTS feedback_embeddings (
    id INT AUTO_INCREMENT PRIMARY KEY,
    reservation_id VARCHAR(45) NOT NULL,
    embedding_vector JSON NOT NULL,
    combined_text_content TEXT NOT NULL,
    extracted_themes JSON,
    extracted_keywords JSON,
    extracted_topics JSON,
    cleaning_analysis JSON,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_reservation_id (reservation_id),
    INDEX idx_updated_at (updated_at),
    FOREIGN KEY (reservation_id) REFERENCES reviews(reservation_id) ON DELETE CASCADE,
    UNIQUE KEY unique_reservation_embedding (reservation_id)
);