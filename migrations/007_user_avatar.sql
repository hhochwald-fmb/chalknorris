-- Profilbild bzw. Icon-Avatar: NULL = Initialen, „icon:<name>:<farbe>“ oder „img:<dateiname>“ (storage/avatars).
ALTER TABLE users ADD COLUMN avatar VARCHAR(100) NULL AFTER name;
