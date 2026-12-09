CREATE TABLE admin_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  github_id TEXT NOT NULL,
  login TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX admin_sessions_expiry ON admin_sessions(expires_at);
