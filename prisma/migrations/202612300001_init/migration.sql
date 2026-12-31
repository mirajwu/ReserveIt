CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE "Room" (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  location TEXT NOT NULL,
  capacity INTEGER NOT NULL CHECK (capacity > 0)
);

CREATE TABLE "Reservation" (
  id SERIAL PRIMARY KEY,
  "roomId" INTEGER NOT NULL REFERENCES "Room"(id) ON UPDATE CASCADE,
  "reservedBy" TEXT NOT NULL,
  "startAt" TIMESTAMPTZ(3) NOT NULL,
  "endAt" TIMESTAMPTZ(3) NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ("endAt" > "startAt"),
  CONSTRAINT no_overlapping_bookings EXCLUDE USING gist (
    "roomId" WITH =,
    tstzrange("startAt", "endAt", '[)') WITH &&
  ) WHERE (status = 'active')
);
