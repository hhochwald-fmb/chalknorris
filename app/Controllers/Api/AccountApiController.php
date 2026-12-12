<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers\Api;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Services\AccountService;
use ChalkNorris\Services\AuditLog;
use ChalkNorris\Services\Avatar;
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
        // Andere angemeldete Geräte abmelden, dieses bleibt angemeldet
        Auth::refreshPasswordMark();
        AuditLog::log(Auth::id(), 'user.password_changed', 'user', Auth::id());
        return Response::json(['ok' => true, 'message' => 'Dein Passwort wurde geändert. Andere Geräte wurden abgemeldet.', 'csrf' => \ChalkNorris\Core\Csrf::token()]);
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

    /** Anzeigename ändern (sichtbar im Kopfbereich und für Kolleginnen in geteilten Ordnern). */
    public function profile(Request $req): Response
    {
        $name = trim(preg_replace('/\s+/u', ' ', (string) $req->input('name', '')) ?? '');
        if (mb_strlen($name) < 2 || mb_strlen($name) > 120) {
            throw new HttpException(422, 'Bitte prüfe deine Eingaben.', ['name' => 'Der Name muss 2 bis 120 Zeichen lang sein.']);
        }
        Database::run('UPDATE users SET name = ? WHERE id = ?', [$name, Auth::id()]);
        AuditLog::log(Auth::id(), 'user.profile_changed', 'user', Auth::id());
        return Response::json(['ok' => true, 'message' => 'Name gespeichert.', 'name' => $name, 'avatar' => Avatar::describe(['id' => Auth::id(), 'name' => $name, 'avatar' => Auth::user()['avatar'] ?? null])]);
    }

    /** Avatar: Bild hochladen (multipart „file“), Icon wählen ({icon, color}) oder entfernen ({clear: true}). */
    public function avatar(Request $req): Response
    {
        $uid = (int) Auth::id();
        if (isset($_FILES['file'])) {
            if (($_FILES['file']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
                throw new HttpException(422, 'Das Bild konnte nicht hochgeladen werden.');
            }
            Avatar::setImage($uid, (string) $_FILES['file']['tmp_name']);
        } elseif ($req->input('clear')) {
            Avatar::clear($uid);
        } else {
            Avatar::setIcon($uid, (string) $req->input('icon', ''), (string) $req->input('color', ''));
        }
        $u = Database::one('SELECT id, name, avatar FROM users WHERE id = ?', [$uid]);
        return Response::json(['ok' => true, 'avatar' => Avatar::describe($u)]);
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
