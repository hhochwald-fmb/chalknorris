-- ChalkNorris Grundschema (alle Tabellen der Spezifikation)
-- utf8mb4, InnoDB, Fremdschlüssel mit ON DELETE CASCADE, wo sinnvoll.

CREATE TABLE users (
    id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name             VARCHAR(120) NOT NULL,
    email            VARCHAR(190) NOT NULL,
    password_hash    VARCHAR(255) NOT NULL,
    role             ENUM('admin','teacher') NOT NULL DEFAULT 'teacher',
    status           ENUM('pending_email','email_verified','active','rejected','disabled') NOT NULL DEFAULT 'pending_email',
    status_reason    VARCHAR(500) NULL,
    approved_by      INT UNSIGNED NULL,
    approved_at      DATETIME NULL,
    email_verified_at DATETIME NULL,
    privacy_accepted_at DATETIME NULL,
    last_login_at    DATETIME NULL,
    storage_quota_mb INT UNSIGNED NULL COMMENT 'NULL = Standard aus settings',
    preferences      JSON NULL COMMENT 'z. B. eigene Widget-Leiste',
    created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_users_email (email),
    KEY idx_users_status (status),
    CONSTRAINT fk_users_approved_by FOREIGN KEY (approved_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE user_tokens (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id     INT UNSIGNED NOT NULL,
    type        ENUM('verify','reset','remember','present') NOT NULL,
    token_hash  CHAR(64) NOT NULL,
    expires_at  DATETIME NULL COMMENT 'NULL = bis Widerruf (Präsentationslink)',
    meta        JSON NULL,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_tokens_hash (token_hash),
    KEY idx_tokens_user_type (user_id, type),
    CONSTRAINT fk_tokens_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE folders (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id     INT UNSIGNED NOT NULL,
    parent_id   INT UNSIGNED NULL,
    name        VARCHAR(120) NOT NULL,
    color       VARCHAR(20) NULL,
    sort_order  INT NOT NULL DEFAULT 0,
    is_shared   TINYINT(1) NOT NULL DEFAULT 0,
    deleted_at  DATETIME NULL,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_folders_user_parent (user_id, parent_id),
    CONSTRAINT fk_folders_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_folders_parent FOREIGN KEY (parent_id) REFERENCES folders (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE folder_members (
    folder_id   INT UNSIGNED NOT NULL,
    user_id     INT UNSIGNED NOT NULL,
    permission  ENUM('view','edit') NOT NULL DEFAULT 'view',
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (folder_id, user_id),
    CONSTRAINT fk_fm_folder FOREIGN KEY (folder_id) REFERENCES folders (id) ON DELETE CASCADE,
    CONSTRAINT fk_fm_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE decks (
    id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id         INT UNSIGNED NOT NULL,
    folder_id       INT UNSIGNED NULL,
    title           VARCHAR(200) NOT NULL,
    play_mode       ENUM('manual','auto','todo','loop') NOT NULL DEFAULT 'manual',
    lesson_minutes  SMALLINT UNSIGNED NOT NULL DEFAULT 45,
    tags            VARCHAR(500) NULL,
    settings        JSON NULL,
    last_used_at    DATETIME NULL,
    deleted_at      DATETIME NULL,
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_decks_user_folder (user_id, folder_id),
    CONSTRAINT fk_decks_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_decks_folder FOREIGN KEY (folder_id) REFERENCES folders (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE screens (
    id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    deck_id         INT UNSIGNED NOT NULL,
    position        INT NOT NULL DEFAULT 0,
    title           VARCHAR(200) NOT NULL DEFAULT '',
    duration_sec    INT UNSIGNED NULL COMMENT 'NULL = bis Klick',
    transition      ENUM('none','fade') NOT NULL DEFAULT 'none',
    on_enter        JSON NULL COMMENT 'Aktion beim Betreten',
    background      JSON NULL,
    content         JSON NULL COMMENT 'Widgets mit Position und Einstellungen',
    search_text     TEXT NULL COMMENT 'Textinhalte für die Suche',
    thumbnail_path  VARCHAR(255) NULL,
    deleted_at      DATETIME NULL,
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_screens_deck_pos (deck_id, position),
    CONSTRAINT fk_screens_deck FOREIGN KEY (deck_id) REFERENCES decks (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE todo_lists (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    screen_id   INT UNSIGNED NOT NULL,
    widget_uid  VARCHAR(40) NOT NULL,
    mode        ENUM('list','checklist','manual','auto','clock') NOT NULL DEFAULT 'auto',
    settings    JSON NULL,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_todo_widget (screen_id, widget_uid),
    CONSTRAINT fk_todo_screen FOREIGN KEY (screen_id) REFERENCES screens (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE todo_steps (
    id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    todo_list_id      INT UNSIGNED NOT NULL,
    position          INT NOT NULL DEFAULT 0,
    title             VARCHAR(200) NOT NULL,
    description       TEXT NULL,
    duration_sec      INT UNSIGNED NULL COMMENT 'NULL = ohne Zeit, wartet auf Klick',
    start_time        TIME NULL COMMENT 'für uhrzeit-gebundenen Modus',
    social_form       VARCHAR(30) NULL,
    linked_screen_id  INT UNSIGNED NULL,
    is_break          TINYINT(1) NOT NULL DEFAULT 0,
    sound             VARCHAR(60) NULL,
    warn_before       TINYINT(1) NOT NULL DEFAULT 0 COMMENT '„1 Minute vorher“-Hinweis',
    created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_steps_list_pos (todo_list_id, position),
    CONSTRAINT fk_steps_list FOREIGN KEY (todo_list_id) REFERENCES todo_lists (id) ON DELETE CASCADE,
    CONSTRAINT fk_steps_screen FOREIGN KEY (linked_screen_id) REFERENCES screens (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE playback_states (
    deck_id     INT UNSIGNED NOT NULL,
    device_key  VARCHAR(64) NOT NULL,
    state       JSON NOT NULL,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (deck_id, device_key),
    CONSTRAINT fk_playback_deck FOREIGN KEY (deck_id) REFERENCES decks (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE class_lists (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id     INT UNSIGNED NOT NULL,
    name        VARCHAR(120) NOT NULL,
    names       JSON NOT NULL,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_classlists_user (user_id),
    CONSTRAINT fk_classlists_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE media (
    id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id        INT UNSIGNED NOT NULL,
    type           ENUM('image','pdf','video','audio') NOT NULL,
    original_name  VARCHAR(255) NOT NULL,
    path           VARCHAR(255) NOT NULL,
    size_bytes     BIGINT UNSIGNED NOT NULL DEFAULT 0,
    mime           VARCHAR(100) NOT NULL,
    created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_media_user (user_id),
    CONSTRAINT fk_media_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE polls (
    id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    screen_id         INT UNSIGNED NOT NULL,
    widget_uid        VARCHAR(40) NOT NULL,
    questions         JSON NOT NULL,
    settings          JSON NULL,
    status            ENUM('draft','open','closed') NOT NULL DEFAULT 'draft',
    join_code         CHAR(6) NULL,
    current_question  INT NOT NULL DEFAULT 0,
    results_visible   TINYINT(1) NOT NULL DEFAULT 1,
    results_snapshot  JSON NULL COMMENT 'aggregierte Ergebnisse, falls gewünscht',
    opened_at         DATETIME NULL,
    closed_at         DATETIME NULL,
    created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_polls_code (join_code),
    UNIQUE KEY uq_polls_widget (screen_id, widget_uid),
    CONSTRAINT fk_polls_screen FOREIGN KEY (screen_id) REFERENCES screens (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE poll_votes (
    id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    poll_id         INT UNSIGNED NOT NULL,
    question_index  INT NOT NULL,
    device_hash     CHAR(64) NOT NULL,
    answer          JSON NOT NULL,
    hidden          TINYINT(1) NOT NULL DEFAULT 0,
    approved        TINYINT(1) NOT NULL DEFAULT 1,
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_votes_poll_q (poll_id, question_index, id),
    KEY idx_votes_device (poll_id, question_index, device_hash),
    CONSTRAINT fk_votes_poll FOREIGN KEY (poll_id) REFERENCES polls (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE templates (
    id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    deck_id       INT UNSIGNED NOT NULL,
    title         VARCHAR(200) NOT NULL,
    description   VARCHAR(1000) NULL,
    published_by  INT UNSIGNED NULL,
    created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_templates_deck FOREIGN KEY (deck_id) REFERENCES decks (id) ON DELETE CASCADE,
    CONSTRAINT fk_templates_user FOREIGN KEY (published_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE settings (
    `key`       VARCHAR(100) NOT NULL PRIMARY KEY,
    value       MEDIUMTEXT NULL,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE audit_log (
    id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id      INT UNSIGNED NULL COMMENT 'wer (NULL = System/gelöscht)',
    action       VARCHAR(60) NOT NULL,
    target_type  VARCHAR(40) NULL,
    target_id    INT UNSIGNED NULL,
    details      JSON NULL,
    created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_audit_created (created_at),
    CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Zusatztabelle (nicht in der Spezifikation): Login-Drosselung.
-- Schlüssel sind HMAC-Hashes von E-Mail bzw. IP, keine Klartext-IPs; Einträge verfallen nach 15 min.
CREATE TABLE login_attempts (
    key_hash      CHAR(64) NOT NULL PRIMARY KEY,
    attempts      INT UNSIGNED NOT NULL DEFAULT 0,
    locked_until  DATETIME NULL,
    created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
