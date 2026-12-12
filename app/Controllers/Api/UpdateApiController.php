<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers\Api;

use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Migrator;
use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Services\AuditLog;
use ChalkNorris\Services\Auth;
use ChalkNorris\Services\Updater;

/** Admin: nach Updates suchen, Update installieren (GitHub oder ZIP-Upload). */
final class UpdateApiController
{
    public function status(Request $req): Response
    {
        return Response::json([
            'version' => CN_VERSION,
            'repo' => Updater::repo(),
            'defaultRepo' => Updater::DEFAULT_REPO,
            'git' => Updater::isGitCheckout(),
            'zip' => class_exists(\ZipArchive::class),
            'curl' => function_exists('curl_init'),
            'pendingMigrations' => Migrator::pending(),
            'backups' => Updater::backups(),
            'php' => PHP_VERSION,
        ]);
    }

    public function check(Request $req): Response
    {
        return Response::json(Updater::checkLatest());
    }

    public function install(Request $req): Response
    {
        $this->guardGit($req);
        $zip = Updater::downloadLatest();
        try {
            return $this->apply($zip, 'github');
        } finally {
            @unlink($zip);
        }
    }

    public function upload(Request $req): Response
    {
        $this->guardGit($req);
        $file = $_FILES['file'] ?? null;
        if (!is_array($file) || ($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || !is_uploaded_file((string) $file['tmp_name'])) {
            throw new HttpException(422, 'Bitte wähle das ZIP-Paket eines ChalkNorris-Releases.');
        }
        return $this->apply((string) $file['tmp_name'], 'upload', (bool) $req->input('reinstall', false));
    }

    /** Nur Migrationen ausführen (z. B. nach einem Update per FTP). */
    public function migrate(Request $req): Response
    {
        $ran = Migrator::run();
        if ($ran) {
            AuditLog::log(Auth::id(), 'admin.migrations', null, null, ['migrations' => $ran]);
        }
        return Response::json(['ok' => true, 'migrations' => $ran, 'message' => $ran ? count($ran) . ' Migration(en) ausgeführt.' : 'Die Datenbank ist aktuell.']);
    }

    private function apply(string $zip, string $source, bool $reinstall = false): Response
    {
        $from = CN_VERSION;
        $r = Updater::applyZip($zip, $reinstall);
        $ran = Migrator::run();
        AuditLog::log(Auth::id(), 'admin.update', null, null, ['from' => $from, 'to' => $r['version'], 'source' => $source, 'files' => $r['files'], 'migrations' => $ran]);
        return Response::json([
            'ok' => true,
            'version' => $r['version'],
            'migrations' => $ran,
            'backup' => $r['backup'],
            'message' => "ChalkNorris $r[version] ist installiert ($r[files] Dateien" . ($ran ? ', ' . count($ran) . ' Migration(en)' : '') . '). Die Seite wird neu geladen.',
        ]);
    }

    /** In einem Git-Checkout würde ein Update die Arbeitskopie verändern – nur mit ausdrücklicher Bestätigung. */
    private function guardGit(Request $req): void
    {
        if (Updater::isGitCheckout() && !$req->input('force_git', false)) {
            throw new HttpException(409, 'Diese Installation ist ein Git-Checkout. Aktualisiere sie besser mit „git pull“.');
        }
    }
}
