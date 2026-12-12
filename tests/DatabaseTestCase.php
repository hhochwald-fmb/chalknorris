<?php
declare(strict_types=1);

namespace ChalkNorris\Tests;

use ChalkNorris\Core\Database;
use ChalkNorris\Services\Auth;
use ChalkNorris\Services\Mailer;
use ChalkNorris\Services\Settings;
use PHPUnit\Framework\TestCase;

/** Baut vor jedem Test das Schema frisch aus den Migrationen auf. */
abstract class DatabaseTestCase extends TestCase
{
    protected function setUp(): void
    {
        $pdo = Database::pdo();
        $pdo->exec('SET FOREIGN_KEY_CHECKS = 0');
        foreach ($pdo->query('SHOW TABLES')->fetchAll(\PDO::FETCH_COLUMN) as $t) {
            $pdo->exec("DROP TABLE `$t`");
        }
        $pdo->exec('SET FOREIGN_KEY_CHECKS = 1');
        $files = glob(CN_ROOT . '/migrations/*.sql');
        sort($files, SORT_NATURAL);
        foreach ($files as $f) {
            $sql = preg_replace('/^\s*--.*$/m', '', (string) file_get_contents($f));
            foreach (preg_split('/;\s*$/m', (string) $sql) as $stmt) {
                if (trim($stmt) !== '') {
                    $pdo->exec($stmt);
                }
            }
        }
        Settings::flush();
        Auth::reset();
        Mailer::$sent = [];
    }

    /** Token aus dem Link der zuletzt an $to geschickten Mail. */
    protected function tokenFromMail(string $to, string $path): string
    {
        foreach (array_reverse(Mailer::$sent) as $m) {
            if ($m['to'] === $to && preg_match('#/' . $path . '/([a-f0-9]{64})#', $m['body'], $mm)) {
                return $mm[1];
            }
        }
        $this->fail("Keine Mail mit /$path/-Link an $to gefunden");
    }
}
