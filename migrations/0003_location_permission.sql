-- Guardian authorisation for location, copied by staff from the signed paper form.
-- Off by default: without it no location is stored for the student.
ALTER TABLE users ADD COLUMN location_allowed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN location_allowed_by TEXT;
ALTER TABLE users ADD COLUMN location_allowed_at TEXT;
