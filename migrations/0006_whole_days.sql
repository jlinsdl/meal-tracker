-- Which main meals someone usually eats, as a JSON list. Null until they say; empty when it varies.
ALTER TABLE users ADD COLUMN usual_meals TEXT CHECK (usual_meals IS NULL OR json_valid(usual_meals));
-- Whether their agent may ask, the next day, about a meal that seems to be missing.
ALTER TABLE users ADD COLUMN ask_missed INTEGER NOT NULL DEFAULT 1 CHECK (ask_missed IN (0, 1));

-- Whether the meal had a real portion of these. Null: nobody looked, as in every earlier meal.
ALTER TABLE meals ADD COLUMN vegetables INTEGER CHECK (vegetables IN (0, 1));
ALTER TABLE meals ADD COLUMN fruit INTEGER CHECK (fruit IN (0, 1));

-- What the person said about a day. Without a row, the usual meals decide whether it is whole.
CREATE TABLE days (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  local_date TEXT NOT NULL,
  complete INTEGER NOT NULL CHECK (complete IN (0, 1)),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, local_date)
);
