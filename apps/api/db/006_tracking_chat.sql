-- Live tracking & chat
CREATE TABLE trip_last_location (
  listing_id UUID PRIMARY KEY REFERENCES listings(id) ON DELETE CASCADE,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  heading REAL,
  speed REAL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Breadcrumbs kept only for safety/dispute review. Retention: purge after 30 days (job TODO).
CREATE TABLE trip_location_points (
  id BIGSERIAL PRIMARY KEY,
  listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_trip_points ON trip_location_points (listing_id, id);

CREATE TABLE chat_messages (
  id BIGSERIAL PRIMARY KEY,
  booking_id UUID NOT NULL REFERENCES bookings(id),
  sender_id UUID NOT NULL REFERENCES users(id),
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_chat_booking ON chat_messages (booking_id, id);
