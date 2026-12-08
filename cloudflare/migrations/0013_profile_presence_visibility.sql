ALTER TABLE users ADD COLUMN presence_visibility TEXT NOT NULL DEFAULT 'everyone' CHECK (presence_visibility IN ('everyone','followers','hidden'));
