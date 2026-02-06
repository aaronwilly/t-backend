-- Add performance indexes for reviews query optimization
-- These indexes will significantly improve JOIN performance

-- Indexes for reviews table
CREATE INDEX idx_reviews_reservation_id ON reviews(reservation_id);
CREATE INDEX idx_reviews_created_datetime ON reviews(createdDateTime);
CREATE INDEX idx_reviews_created_datetime_reservation_id ON reviews(createdDateTime, reservation_id);

-- Indexes for reservations table  
CREATE INDEX idx_reservations_reservation_id ON reservations(reservation_id);
CREATE INDEX idx_reservations_multiunit_id ON reservations(multiunit_id);
CREATE INDEX idx_reservations_date_from ON reservations(date_from);
CREATE INDEX idx_reservations_date_to ON reservations(date_to);

-- Indexes for multiunit_attributes table
CREATE INDEX idx_multiunit_attributes_multiunit_id ON multiunit_attributes(multiunit_id);
CREATE INDEX idx_multiunit_attributes_city ON multiunit_attributes(city);
CREATE INDEX idx_multiunit_attributes_multi_building ON multiunit_attributes(multi_building);

-- Indexes for feedback table
CREATE INDEX idx_feedback_reservation_id ON feedback(reservation_id);

-- Composite indexes for common query patterns
CREATE INDEX idx_reservations_multiunit_id_date_from ON reservations(multiunit_id, date_from);
