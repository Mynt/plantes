-- Roles: sysadmin (system administrator), school_admin (teacher who administers
-- a school's data), teacher, student. Students have no email: they sign in with
-- a personal access code that a school admin or teacher generates.

CREATE TABLE schools (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('sysadmin','school_admin','teacher','student')),
  school_id TEXT REFERENCES schools(id),
  email TEXT UNIQUE,
  name TEXT NOT NULL,
  pw_hash TEXT,
  code_hash TEXT UNIQUE,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  last_login_at TEXT,
  CHECK ((role = 'student' AND email IS NULL AND code_hash IS NOT NULL)
      OR (role <> 'student' AND email IS NOT NULL AND pw_hash IS NOT NULL)),
  CHECK ((role = 'sysadmin' AND school_id IS NULL)
      OR (role <> 'sysadmin' AND school_id IS NOT NULL))
);
CREATE INDEX idx_users_school_role ON users(school_id, role);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE login_attempts (
  key TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX idx_login_attempts_key ON login_attempts(key, at);

CREATE TABLE groups (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id),
  name TEXT NOT NULL,
  course TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX idx_groups_school ON groups(school_id);

-- Students and teachers are both attached to groups through this table.
CREATE TABLE group_members (
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX idx_group_members_user ON group_members(user_id);

CREATE TABLE plant_lists (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id),
  owner_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  -- published: students of the assigned groups can see and answer the list.
  -- revealed: reference photos become visible to students who completed it.
  published INTEGER NOT NULL DEFAULT 0,
  revealed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_plant_lists_school ON plant_lists(school_id);

CREATE TABLE list_plants (
  id TEXT PRIMARY KEY,
  list_id TEXT NOT NULL REFERENCES plant_lists(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_list_plants_list ON list_plants(list_id);

CREATE TABLE list_groups (
  list_id TEXT NOT NULL REFERENCES plant_lists(id) ON DELETE CASCADE,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  PRIMARY KEY (list_id, group_id)
);

-- One submission per student per list (list_id set), or any number of free
-- submissions (list_id NULL). Enforced by the partial unique index below.
CREATE TABLE submissions (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id),
  student_id TEXT NOT NULL REFERENCES users(id),
  list_id TEXT REFERENCES plant_lists(id),
  title TEXT NOT NULL DEFAULT '',
  observed_on TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','graded')),
  complete INTEGER NOT NULL DEFAULT 0,
  grade REAL,
  teacher_comment TEXT NOT NULL DEFAULT '',
  graded_by TEXT REFERENCES users(id),
  graded_at TEXT,
  submitted_at TEXT,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX idx_submissions_student_list
  ON submissions(student_id, list_id) WHERE list_id IS NOT NULL;
CREATE INDEX idx_submissions_school ON submissions(school_id, status);
CREATE INDEX idx_submissions_list ON submissions(list_id);

CREATE TABLE submission_plants (
  id TEXT PRIMARY KEY,
  submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  list_plant_id TEXT REFERENCES list_plants(id),
  proposed_name TEXT NOT NULL DEFAULT '',
  habitat TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  lat REAL,
  lng REAL,
  accuracy_m REAL,
  geo_source TEXT CHECK (geo_source IN ('gps','exif','manual')),
  taken_at TEXT,
  review_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (review_status IN ('pending','correct','partial','incorrect')),
  correct_name TEXT NOT NULL DEFAULT '',
  review_comment TEXT NOT NULL DEFAULT '',
  score REAL
);
CREATE INDEX idx_submission_plants_submission ON submission_plants(submission_id);

-- Photos of a student's plant (owner_kind = 'submission_plant') or the
-- teacher's reference photos of a list plant (owner_kind = 'list_plant').
CREATE TABLE photos (
  id TEXT PRIMARY KEY,
  owner_kind TEXT NOT NULL CHECK (owner_kind IN ('submission_plant','list_plant')),
  owner_id TEXT NOT NULL,
  school_id TEXT NOT NULL REFERENCES schools(id),
  r2_key TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  uploaded_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX idx_photos_owner ON photos(owner_kind, owner_id);

-- Proof of what each person agreed to (privacy policy, location use).
CREATE TABLE consents (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('privacy','location')),
  version TEXT NOT NULL,
  granted INTEGER NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX idx_consents_user ON consents(user_id, kind, at);
