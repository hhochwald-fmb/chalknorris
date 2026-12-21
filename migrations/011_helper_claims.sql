-- Helfersystem: Welches Gerät hat welchen Namen gewählt? Ein Gerät hat höchstens eine Kachel;
-- bei Vornamen gehört jede Kachel höchstens einem Gerät (geprüft in HelperService::claim).
-- Gespeichert wird nur ein HMAC-Hash der zufälligen Geräte-ID je Sitzung; gelöscht beim Beenden, spätestens nach 4 h.
CREATE TABLE helper_claims (
    board_id     INT UNSIGNED NOT NULL,
    device_hash  CHAR(64) NOT NULL,
    tile_id      VARCHAR(16) NOT NULL,
    created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (board_id, device_hash),
    KEY idx_helper_claims_tile (board_id, tile_id),
    CONSTRAINT fk_helper_claim_board FOREIGN KEY (board_id) REFERENCES helper_boards (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
