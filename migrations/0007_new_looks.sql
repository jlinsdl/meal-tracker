-- Orbit takes the place of Porcelain, and Painted is new. Everyone else keeps the look they chose.
-- The users table is not rebuilt: dropping it would delete every record that belongs to someone.
ALTER TABLE users ADD COLUMN style TEXT NOT NULL DEFAULT 'orbit'
  CHECK (style IN ('orbit', 'painted', 'citrus', 'dusk'));
UPDATE users SET style = CASE look WHEN 'porcelain' THEN 'orbit' ELSE look END;
ALTER TABLE users DROP COLUMN look;
ALTER TABLE users RENAME COLUMN style TO look;
