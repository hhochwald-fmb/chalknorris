-- Phase 6: Vorlagen sind eingefrorene Kopien (decks.is_template), nicht in der Bibliothek sichtbar
ALTER TABLE decks
    ADD COLUMN is_template TINYINT(1) NOT NULL DEFAULT 0 AFTER settings,
    ADD KEY idx_decks_template (is_template);

-- Freigaben schnell für „Geteilt mit mir“ finden
ALTER TABLE folder_members
    ADD KEY idx_fm_user (user_id);
