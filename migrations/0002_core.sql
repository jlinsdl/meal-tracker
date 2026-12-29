-- One row: this is a single-user service.
CREATE TABLE settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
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

CREATE TABLE meals (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE,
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
  deleted_at TEXT
);
CREATE INDEX meals_by_date ON meals (local_date) WHERE deleted_at IS NULL;

CREATE TABLE weights (
  local_date TEXT PRIMARY KEY,
  weight_kg REAL NOT NULL CHECK (weight_kg > 0),
  source TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE api_keys (
  name TEXT PRIMARY KEY,
  key_hash TEXT NOT NULL UNIQUE,
  scope TEXT NOT NULL CHECK (scope IN ('read', 'write')),
  created_at TEXT NOT NULL,
  disabled_at TEXT
);
