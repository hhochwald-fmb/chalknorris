<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

use ChalkNorris\Core\Database;

/**
 * Löschfristen (DSGVO) und Aufräumarbeiten. Läuft täglich – per Cronjob (bin/cleanup.php), per Web-Cron-Adresse
 * (/cron/<token>) oder automatisch: liegt der letzte Lauf über 24 h zurück, stößt ihn die nächste Seitenanfrage an.
 */
final class Maintenance
{
    public const INTERVAL = 86400;
    /** Aufbewahrung des Aktionsprotokolls in Monaten */
    public const AUDIT_MONTHS = 12;
    /** Protokolldateien (storage/logs/*.log) werden alle 30 Tage gewechselt; die Vorgängerdatei fällt beim nächsten Wechsel weg. */
    public const LOG_ROTATE_DAYS = 30;

    /** @return array<string,int> Anzahl betroffener Zeilen je Aufgabe */
    public static function cleanup(): array
    {
        $tasks = [
            // Abgelaufene Tokens sofort
            'Abgelaufene Tokens' => 'DELETE FROM user_tokens WHERE expires_at IS NOT NULL AND expires_at < NOW()',
            // Login-Drosselung: Einträge ohne aktive Sperre, älter als 15 Minuten
            'Login-Drosselung' => 'DELETE FROM login_attempts WHERE (locked_until IS NULL OR locked_until < NOW()) AND updated_at < NOW() - INTERVAL 15 MINUTE',
            'Display-Anmeldungen per Handy' => 'DELETE FROM login_pairings WHERE expires_at < NOW()',
            'Fernbedienungs-Befehle' => 'DELETE FROM remote_commands WHERE created_at < NOW() - INTERVAL 1 HOUR',
            'Alte Präsentationsstände' => 'DELETE FROM playback_states WHERE updated_at < NOW() - INTERVAL 30 DAY',
            // Unbestätigte und abgelehnte Konten nach 30 Tagen
            'Unbestätigte/abgelehnte Konten' => "DELETE FROM users WHERE status IN ('pending_email','rejected') AND updated_at < NOW() - INTERVAL 30 DAY",
            // Abstimmungen, die seit 24 h offen sind (vergessen), schließen
            'Vergessene offene Abstimmungen' => "UPDATE polls SET status = 'closed', closed_at = NOW() WHERE status = 'open' AND opened_at < NOW() - INTERVAL 24 HOUR",
            // Helfersystem: vergessene Sitzungen (länger als 4 h offen) samt Namen und Status löschen.
            // Greift zusätzlich bei jedem Zugriff (HelperService::expire); hier für Sitzungen, die niemand mehr abfragt.
            'Helfersystem: Status' => "DELETE s FROM helper_states s JOIN helper_boards b ON b.id = s.board_id WHERE b.status <> 'open' OR b.opened_at < NOW() - INTERVAL 4 HOUR",
            'Helfersystem: Gerätezuordnungen' => "DELETE c FROM helper_claims c JOIN helper_boards b ON b.id = c.board_id WHERE b.status <> 'open' OR b.opened_at < NOW() - INTERVAL 4 HOUR",
            'Helfersystem: Sitzungen' => "UPDATE helper_boards SET status = 'closed', tiles = '[]', join_code = NULL, closed_at = NOW() WHERE status = 'open' AND opened_at < NOW() - INTERVAL 4 HOUR",
            'Abstimm-Drosselung' => 'DELETE FROM vote_limits WHERE window_start < NOW() - INTERVAL 10 MINUTE',
            // Stimmen 24 h nach Schließen der Abstimmung
            'Abstimmungs-Stimmen' => "DELETE v FROM poll_votes v JOIN polls p ON p.id = v.poll_id WHERE p.status = 'closed' AND p.closed_at < NOW() - INTERVAL 24 HOUR",
            'Join-Codes geschlossener Abstimmungen' => "UPDATE polls SET join_code = NULL WHERE status = 'closed' AND join_code IS NOT NULL AND closed_at < NOW() - INTERVAL 24 HOUR",
            // Papierkorb nach 30 Tagen endgültig löschen
            'Papierkorb: Abläufe' => 'DELETE FROM decks WHERE deleted_at IS NOT NULL AND deleted_at < NOW() - INTERVAL 30 DAY',
            'Papierkorb: Screens' => 'DELETE FROM screens WHERE deleted_at IS NOT NULL AND deleted_at < NOW() - INTERVAL 30 DAY',
            'Papierkorb: Ordner' => 'DELETE FROM folders WHERE deleted_at IS NOT NULL AND deleted_at < NOW() - INTERVAL 30 DAY',
        ];
        $report = [];
        foreach ($tasks as $label => $sql) {
            $report[$label] = Database::run($sql)->rowCount();
        }
        // Aktionsprotokoll: nach 12 Monaten löschen; E-Mail-Adressen gelöschter Konten sofort entfernen
        $report['Aktionsprotokoll: ältere Einträge'] = Database::run(
            'DELETE FROM audit_log WHERE created_at < NOW() - INTERVAL ' . self::AUDIT_MONTHS . ' MONTH'
        )->rowCount();
        $report['Aktionsprotokoll: gelöschte Konten'] = AuditLog::forgetDeletedUsers();
        $report['Protokolldateien'] = self::rotateLogs();
        $report['Temporäre Dateien'] = self::purgeTmp();
        Settings::set('cleanup_last_run', (string) time());
        return $report;
    }

    /**
     * Protokolldateien (Fehler, Mail-Protokoll der Entwicklung, Cron-Ausgabe) begrenzen: Alle 30 Tage wird
     * „x.log“ zu „x.log.1“ (die alte „x.log.1“ wird gelöscht). Einträge sind damit höchstens etwa 60 Tage alt.
     *
     * @return int Anzahl gewechselter Dateien
     */
    public static function rotateLogs(string $dir = CN_ROOT . '/storage/logs', ?int $now = null): int
    {
        $now ??= time();
        $stampFile = $dir . '/.rotated';
        $last = is_file($stampFile) ? (int) file_get_contents($stampFile) : 0;
        if ($last === 0) {
            // Erster Lauf: nur den Zeitpunkt merken, damit bestehende Dateien ihre volle Frist bekommen
            @file_put_contents($stampFile, (string) $now);
            return 0;
        }
        if ($now - $last < self::LOG_ROTATE_DAYS * self::INTERVAL) {
            return 0;
        }
        // Vorgängerdateien vom letzten Wechsel löschen (auch solche ohne neue Einträge), dann aktuelle Dateien wechseln
        foreach (glob($dir . '/*.log.1') ?: [] as $f) {
            @unlink($f);
        }
        $n = 0;
        foreach (glob($dir . '/*.log') ?: [] as $f) {
            if (is_file($f) && @rename($f, $f . '.1')) {
                $n++;
            }
        }
        @file_put_contents($stampFile, (string) $now);
        return $n;
    }

    /** Liegengebliebene Export-/Importdateien älter als 1 Tag löschen. */
    private static function purgeTmp(): int
    {
        $n = 0;
        foreach (glob(CN_ROOT . '/storage/tmp/*') ?: [] as $f) {
            if (is_file($f) && basename($f) !== '.gitkeep' && filemtime($f) < time() - self::INTERVAL && @unlink($f)) {
                $n++;
            }
        }
        return $n;
    }

    /**
     * Automatik ohne Cronjob: höchstens einmal pro Intervall. Der Lauf wird atomar „reserviert“,
     * damit gleichzeitige Anfragen ihn nicht doppelt starten.
     */
    public static function runIfDue(int $interval = self::INTERVAL): bool
    {
        $now = time();
        $claimed = Database::run(
            "INSERT INTO settings (`key`, value) VALUES ('cleanup_last_run', ?)
             ON DUPLICATE KEY UPDATE value = IF(CAST(value AS UNSIGNED) < ?, VALUES(value), value)",
            [(string) $now, $now - $interval]
        )->rowCount() > 0;
        if (!$claimed) {
            return false;
        }
        self::cleanup();
        return true;
    }

    /** Geheimer Schlüssel für die Web-Cron-Adresse (wird bei Bedarf angelegt). */
    public static function cronToken(): string
    {
        $t = Settings::get('cron_token');
        if (!preg_match('/^[a-f0-9]{32}$/', $t)) {
            $t = bin2hex(random_bytes(16));
            Settings::set('cron_token', $t);
        }
        return $t;
    }

    public static function lastRun(): ?int
    {
        $t = (int) Settings::get('cleanup_last_run');
        return $t > 0 ? $t : null;
    }
}
