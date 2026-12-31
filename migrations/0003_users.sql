-- From one person to many: every record now names its owner.
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  -- Google's account id. No e-mail address or name is stored. Empty until the first sign-in.
  google_id TEXT UNIQUE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  language TEXT NOT NULL DEFAULT 'zh' CHECK (language IN ('zh', 'en')),
  look TEXT NOT NULL DEFAULT 'porcelain' CHECK (look IN ('porcelain', 'citrus', 'dusk')),
  created_at TEXT NOT NULL,
  disabled_at TEXT
);
CREATE UNIQUE INDEX one_owner ON users (role) WHERE role = 'owner';

-- Only the hash of an invite code is stored. One code admits one person.
CREATE TABLE invites (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  used_at TEXT,
  used_by TEXT REFERENCES users (id) ON DELETE SET NULL
);

-- Whoever already has data becomes the owner. An empty database gets no owner.
INSERT INTO users (id, role, created_at)
SELECT lower(hex(randomblob(16))), 'owner', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE EXISTS (SELECT 1 FROM settings) OR EXISTS (SELECT 1 FROM meals)
   OR EXISTS (SELECT 1 FROM weights) OR EXISTS (SELECT 1 FROM api_keys);

CREATE TABLE new_settings (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  kcal_target INTEGER NOT NULL CHECK (kcal_target > 0),
  protein_target_g INTEGER NOT NULL CHECK (protein_target_g > 0),
  fat_target_g INTEGER NOT NULL CHECK (fat_target_g > 0),
  carb_target_g INTEGER NOT NULL CHECK (carb_target_g > 0),
  start_weight_kg REAL NOT NULL,
  start_date TEXT NOT NULL,
  goal_weight_kg REAL NOT NULL,
  goal_date TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'Asia/Taipei',
  day_start_hour INTEGER NOT NULL DEFAULT 4 CHECK (day_start_hour BETWEEN 0 AND 12),
  updated_at TEXT NOT NULL
);
INSERT INTO new_settings
SELECT (SELECT id FROM users WHERE role = 'owner'), kcal_target, protein_target_g, fat_target_g,
  carb_target_g, start_weight_kg, start_date, goal_weight_kg, goal_date, timezone, day_start_hour,
  updated_at
FROM settings;
DROP TABLE settings;
ALTER TABLE new_settings RENAME TO settings;

CREATE TABLE new_meals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  eaten_at TEXT NOT NULL,
  local_date TEXT NOT NULL,
  meal_type TEXT NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'dinner', 'snack')),
  name TEXT NOT NULL,
  items TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(items)),
  kcal REAL NOT NULL CHECK (kcal >= 0),
  protein_g REAL NOT NULL CHECK (protein_g >= 0),
  fat_g REAL NOT NULL CHECK (fat_g >= 0),
  carb_g REAL NOT NULL CHECK (carb_g >= 0),
  confidence TEXT NOT NULL CHECK (confidence IN ('high', 'medium', 'low')),
  note TEXT,
  source TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  UNIQUE (user_id, request_id)
);
INSERT INTO new_meals
SELECT id, (SELECT id FROM users WHERE role = 'owner'), request_id, eaten_at, local_date, meal_type,
  name, items, kcal, protein_g, fat_g, carb_g, confidence, note, source, created_at, updated_at,
  deleted_at
FROM meals;
DROP TABLE meals;
ALTER TABLE new_meals RENAME TO meals;
CREATE INDEX meals_by_date ON meals (user_id, local_date) WHERE deleted_at IS NULL;

CREATE TABLE new_weights (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  local_date TEXT NOT NULL,
  weight_kg REAL NOT NULL CHECK (weight_kg > 0),
  source TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, local_date)
);
INSERT INTO new_weights
SELECT (SELECT id FROM users WHERE role = 'owner'), local_date, weight_kg, source, updated_at
FROM weights;
DROP TABLE weights;
ALTER TABLE new_weights RENAME TO weights;

CREATE TABLE new_api_keys (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  scope TEXT NOT NULL CHECK (scope IN ('read', 'write')),
  created_at TEXT NOT NULL,
  disabled_at TEXT,
  PRIMARY KEY (user_id, name)
);
INSERT INTO new_api_keys
SELECT (SELECT id FROM users WHERE role = 'owner'), name, key_hash, scope, created_at, disabled_at
FROM api_keys;
DROP TABLE api_keys;
ALTER TABLE new_api_keys RENAME TO api_keys;
