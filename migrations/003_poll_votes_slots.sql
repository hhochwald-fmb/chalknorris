-- Phase 5: eine Stimme pro Gerät und Frage (Wortwolke: bis zu 3 Plätze) per eindeutigem Schlüssel,
-- damit auch gleichzeitige Doppel-Klicks nicht zweimal zählen.
ALTER TABLE poll_votes
    ADD COLUMN slot TINYINT UNSIGNED NOT NULL DEFAULT 0 AFTER device_hash,
    ADD UNIQUE KEY uq_votes_device_slot (poll_id, question_index, device_hash, slot);

-- Drosselung des öffentlichen Abstimm-Endpunkts (nur HMAC-Hashes, keine IPs)
CREATE TABLE vote_limits (
    key_hash      CHAR(64) NOT NULL PRIMARY KEY,
    window_start  DATETIME NOT NULL,
    hits          INT UNSIGNED NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
