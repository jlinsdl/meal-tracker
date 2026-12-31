-- Which agent someone logs meals with, so that the page can name it and open it. The service checks
-- the names. There is no list here, because a new agent should not need a change to this table.
ALTER TABLE users ADD COLUMN agent TEXT NOT NULL DEFAULT 'claude';
