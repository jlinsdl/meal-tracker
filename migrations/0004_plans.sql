-- What a person tells us about themselves, used to work out their targets.
CREATE TABLE profiles (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  height_cm REAL NOT NULL CHECK (height_cm > 0),
  birth_year INTEGER NOT NULL,
  sex TEXT NOT NULL CHECK (sex IN ('female', 'male')),
  activity TEXT NOT NULL CHECK (activity IN ('sitting', 'moving', 'physical')),
  sessions INTEGER NOT NULL CHECK (sessions BETWEEN 0 AND 7),
  updated_at TEXT NOT NULL
);

-- Each change of targets starts a new row, so earlier days keep the targets they had.
CREATE TABLE targets (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  from_date TEXT NOT NULL,
  kcal INTEGER NOT NULL CHECK (kcal > 0),
  protein_g INTEGER NOT NULL CHECK (protein_g > 0),
  fat_g INTEGER NOT NULL CHECK (fat_g > 0),
  carb_g INTEGER NOT NULL CHECK (carb_g > 0),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, from_date)
);
INSERT INTO targets
SELECT user_id, start_date, kcal_target, protein_target_g, fat_target_g, carb_target_g, updated_at
FROM settings;

ALTER TABLE settings DROP COLUMN kcal_target;
ALTER TABLE settings DROP COLUMN protein_target_g;
ALTER TABLE settings DROP COLUMN fat_target_g;
ALTER TABLE settings DROP COLUMN carb_target_g;
