-- Anmeldung am Display per Handy (QR-Code): kurzlebig, nach Gebrauch gelöscht, Cron räumt Abgelaufenes auf
CREATE TABLE login_pairings (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    token_hash  CHAR(64) NOT NULL,
    code        CHAR(4) NOT NULL,
    user_id     INT UNSIGNED NULL,
    remember    TINYINT(1) NOT NULL DEFAULT 0,
    expires_at  DATETIME NOT NULL,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_pairing_token (token_hash),
    CONSTRAINT fk_pairing_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
