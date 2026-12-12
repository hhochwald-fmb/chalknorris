<?php
declare(strict_types=1);

namespace ChalkNorris\Core;

/** Führt noch nicht ausgeführte SQL-Migrationen aus migrations/ der Reihe nach aus. */
final class Migrator
{
    /** @return string[] Namen der ausgeführten Migrationen */
    public static function run(?callable $log = null): array
    {
        $pdo = Database::pdo();
        $pdo->exec('CREATE TABLE IF NOT EXISTS schema_migrations (
            filename VARCHAR(190) NOT NULL PRIMARY KEY,
            applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');

        $done = array_flip(array_column(Database::all('SELECT filename FROM schema_migrations'), 'filename'));
        $files = glob(CN_ROOT . '/migrations/*.sql') ?: [];
        sort($files, SORT_NATURAL);

        $ran = [];
        foreach ($files as $file) {
            $name = basename($file);
            if (isset($done[$name])) {
                continue;
            }
            if ($log) {
                $log($name);
            }
            // Kommentarzeilen entfernen und an Semikolon am Zeilenende trennen
            $sql = preg_replace('/^\s*--.*$/m', '', (string) file_get_contents($file));
            foreach (preg_split('/;\s*$/m', (string) $sql) as $statement) {
                if (trim($statement) !== '') {
                    $pdo->exec($statement);
                }
            }
            Database::run('INSERT INTO schema_migrations (filename) VALUES (?)', [$name]);
            $ran[] = $name;
        }
        return $ran;
    }

    /** Anzahl offener Migrationen (für die Admin-Übersicht). */
    public static function pending(): int
    {
        try {
            $done = array_flip(array_column(Database::all('SELECT filename FROM schema_migrations'), 'filename'));
        } catch (\PDOException) {
            $done = [];
        }
        $n = 0;
        foreach (glob(CN_ROOT . '/migrations/*.sql') ?: [] as $f) {
            $n += isset($done[basename($f)]) ? 0 : 1;
        }
        return $n;
    }
}
