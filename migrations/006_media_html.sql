-- HTML-Dateien (z. B. heruntergeladene Claude-Artefakte) als eigener Medientyp.
-- Ausgeliefert werden sie nur abgeschottet (CSP sandbox, siehe MediaService::serveFile).
ALTER TABLE media MODIFY type ENUM('image','pdf','video','audio','html') NOT NULL;
