PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  nickname TEXT,
  photo_experience TEXT CHECK (photo_experience IN ('lt_1','1_4','5_9','gte_10')),
  photo_styles_json TEXT NOT NULL DEFAULT '[]',
  gender TEXT CHECK (gender IN ('male','female','undisclosed')),
  prefers_same_gender INTEGER NOT NULL DEFAULT 0 CHECK (prefers_same_gender IN (0,1)),
  birth_decade INTEGER CHECK (birth_decade IN (1970,1980,1990,2000)),
  profile_completed_at INTEGER,
  is_operator INTEGER NOT NULL DEFAULT 0 CHECK (is_operator IN (0,1)),
  session_version INTEGER NOT NULL DEFAULT 1,
  deleted_at INTEGER,
  created_at INTEGER NOT NULL,
  CHECK (gender != 'undisclosed' OR prefers_same_gender = 0)
);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  event_date_jst TEXT NOT NULL UNIQUE,
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL,
  cutoff_at INTEGER NOT NULL,
  municipality TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','cancelled')),
  match_processed_at INTEGER,
  members_snapshotted_at INTEGER,
  end_processed_at INTEGER,
  activity_mode TEXT CHECK (activity_mode IN ('route','color_hunt','self_guided')),
  activity_selected_by TEXT,
  activity_selected_at INTEGER
);

CREATE TABLE IF NOT EXISTS reservations (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('tentative','matched','unmatched')),
  reserved_at INTEGER NOT NULL,
  matched_at INTEGER,
  absent_at INTEGER,
  UNIQUE(event_id, user_id)
);

CREATE INDEX IF NOT EXISTS reservations_event_status ON reservations(event_id, status, reserved_at);
CREATE INDEX IF NOT EXISTS reservations_user_event ON reservations(user_id, event_id);

CREATE TRIGGER IF NOT EXISTS reservations_max_five
BEFORE INSERT ON reservations
WHEN (SELECT COUNT(*) FROM reservations WHERE event_id = NEW.event_id) >= 5
BEGIN
  SELECT RAISE(ABORT, 'event_full');
END;

CREATE TABLE IF NOT EXISTS event_members (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id),
  snapshotted_at INTEGER NOT NULL,
  PRIMARY KEY(event_id, user_id)
);

CREATE TABLE IF NOT EXISTS event_color_assignments (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id),
  color_id TEXT NOT NULL,
  assigned_at INTEGER NOT NULL,
  PRIMARY KEY(event_id, user_id),
  UNIQUE(event_id, color_id)
);

CREATE TABLE IF NOT EXISTS board_posts (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('checkin','late','absent')),
  marker_media_id TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE(event_id, user_id, kind)
);

CREATE TABLE IF NOT EXISTS media_objects (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  owner_user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('marker','album')),
  r2_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  delete_after INTEGER NOT NULL,
  deletion_status TEXT NOT NULL DEFAULT 'active' CHECK (deletion_status IN ('active','pending','deleted'))
);

CREATE INDEX IF NOT EXISTS media_event_kind ON media_objects(event_id, kind, created_at);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  recipient_user_id TEXT NOT NULL REFERENCES users(id),
  event_id TEXT REFERENCES events(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  read_at INTEGER
);

CREATE INDEX IF NOT EXISTS notifications_user_created ON notifications(recipient_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  reporter_user_id TEXT NOT NULL REFERENCES users(id),
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  target_user_id TEXT REFERENCES users(id),
  media_id TEXT REFERENCES media_objects(id),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  created_at INTEGER NOT NULL,
  resolved_at INTEGER,
  CHECK ((target_user_id IS NOT NULL) != (media_id IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS operator_actions (
  id TEXT PRIMARY KEY,
  operator_user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL,
  target_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
