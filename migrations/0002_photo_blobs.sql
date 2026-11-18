-- Fallback photo storage inside D1, used while no R2 bucket is bound.
-- A D1 row is limited to 2 MB, so uploads in this mode are capped below that.
CREATE TABLE photo_blobs (
  photo_id TEXT PRIMARY KEY REFERENCES photos(id) ON DELETE CASCADE,
  data BLOB NOT NULL
);
