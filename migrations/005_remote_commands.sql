-- Fernbedienung: Befehle vom Handy an das präsentierende Display (kurzlebig, Cron löscht nach 1 h)
CREATE TABLE remote_commands (
    id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    deck_id     INT UNSIGNED NOT NULL,
    command     VARCHAR(20) NOT NULL,
    arg         INT NULL,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_remote_deck (deck_id, id),
    CONSTRAINT fk_remote_deck FOREIGN KEY (deck_id) REFERENCES decks (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
