<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers\Api;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Services\AccountService;
use ChalkNorris\Services\AuditLog;
use ChalkNorris\Services\Auth;
use ChalkNorris\Services\DataExport;
use ChalkNorris\Services\Tokens;

/** Eigenes Konto: Passwort ändern, Konto löschen. */
final class AccountApiController
{
    private function checkPassword(string $password): void
    {
        $hash = (string) Database::value('SELECT password_hash FROM users WHERE id = ?', [Auth::id()]);
        if (!password_verify($password, $hash)) {
            throw new HttpException(422, 'Bitte prüfe deine Eingaben.', ['current' => 'Das aktuelle Passwort stimmt nicht.']);
        }
    }

    public function password(Request $req): Response
    {
        $this->checkPassword((string) $req->input('current', ''));
        $new = (string) $req->input('password', '');
        if (mb_strlen($new) < AccountService::MIN_PASSWORD) {
            throw new HttpException(422, 'Bitte prüfe deine Eingaben.', ['password' => 'Das Passwort muss mindestens ' . AccountService::MIN_PASSWORD . ' Zeichen lang sein.']);
        }
        Database::run('UPDATE users SET password_hash = ? WHERE id = ?', [AccountService::hash($new), Auth::id()]);
        Tokens::deleteForUser((int) Auth::id(), 'remember');
        AuditLog::log(Auth::id(), 'user.password_changed', 'user', Auth::id());
        return Response::json(['ok' => true, 'message' => 'Dein Passwort wurde geändert.']);
    }

    /** Persönliche Einstellungen, z. B. die eigene Widget-Leiste: {"toolbar": ["text", "timer"]} */
    public function preferences(Request $req): Response
    {
        $current = json_decode((string) Database::value('SELECT preferences FROM users WHERE id = ?', [Auth::id()]), true) ?: [];
        $toolbar = $req->input('toolbar');
        if (is_array($toolbar)) {
            $current['toolbar'] = array_values(array_slice(array_filter($toolbar, static fn ($t) => is_string($t) && preg_match('/^[a-z0-9-]{2,30}$/', $t)), 0, 30));
        }
        Database::run('UPDATE users SET preferences = ? WHERE id = ?', [json_encode($current), Auth::id()]);
        return Response::json(['ok' => true, 'preferences' => $current]);
    }

    public function getPreferences(Request $req): Response
    {
        $prefs = json_decode((string) Database::value('SELECT preferences FROM users WHERE id = ?', [Auth::id()]), true) ?: [];
        return Response::json(['preferences' => (object) $prefs]);
    }

    /** Alle eigenen Daten als ZIP (Auskunft/Datenübertragbarkeit, Art. 15/20 DSGVO). */
    public function export(Request $req): Response
    {
        $id = (int) Auth::id();
        $path = DataExport::build($id);
        AuditLog::log($id, 'account.export', 'user', $id);
        $name = 'ChalkNorris-Daten-' . date('Y-m-d') . '.zip';
        return new Response('', 200, [
            'Content-Type' => 'application/zip',
            'Content-Length' => (string) filesize($path),
            'Content-Disposition' => 'attachment; filename="' . $name . '"',
            'Cache-Control' => 'no-store',
            'X-Content-Type-Options' => 'nosniff',
        ], static function () use ($path): void {
            readfile($path);
            @unlink($path);
        });
    }

    public function delete(Request $req): Response
    {
        $this->checkPassword((string) $req->input('current', ''));
        $id = (int) Auth::id();
        AccountService::delete($id, $id);
        Auth::logout($req);
        return Response::json(['ok' => true, 'redirect' => '/login']);
    }
}
