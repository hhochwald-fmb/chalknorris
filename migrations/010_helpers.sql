-- Helfersystem: Status je Kachel (Vorname oder Gruppe), umschaltbar an der Tafel oder per iPad (/v/{code}).
-- Kachel-Namen liegen nur während einer offenen Sitzung hier; beim Schließen werden sie und alle Status gelöscht.
CREATE TABLE helper_boards (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    screen_id   INT UNSIGNED NOT NULL,
    widget_uid  VARCHAR(40) NOT NULL,
    mode        ENUM('names','groups') NOT NULL DEFAULT 'names',
    tiles       JSON NOT NULL,
    status      ENUM('draft','open','closed') NOT NULL DEFAULT 'draft',
    join_code   CHAR(6) NULL,
    opened_at   DATETIME NULL,
    closed_at   DATETIME NULL,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_helper_code (join_code),
    UNIQUE KEY uq_helper_widget (screen_id, widget_uid),
    CONSTRAINT fk_helper_screen FOREIGN KEY (screen_id) REFERENCES screens (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE helper_states (
    board_id    INT UNSIGNED NOT NULL,
    tile_id     VARCHAR(16) NOT NULL,
    status      ENUM('work','help','done','helper') NOT NULL DEFAULT 'work',
    name        VARCHAR(20) NULL COMMENT 'selbst gewählter Gruppenname',
    changed_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (board_id, tile_id),
    CONSTRAINT fk_helper_state_board FOREIGN KEY (board_id) REFERENCES helper_boards (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
