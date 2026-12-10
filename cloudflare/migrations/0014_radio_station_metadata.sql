ALTER TABLE radio_stations ADD COLUMN logo_url TEXT;
ALTER TABLE radio_stations ADD COLUMN listener_count INTEGER NOT NULL DEFAULT 0;
