CREATE TABLE portfolio_image_chunks (
  media_id TEXT NOT NULL,
  part INTEGER NOT NULL,
  bytes BLOB NOT NULL,
  PRIMARY KEY (media_id, part)
) WITHOUT ROWID;
