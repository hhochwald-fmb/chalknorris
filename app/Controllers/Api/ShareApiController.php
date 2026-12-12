<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers\Api;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Services\Access;
use ChalkNorris\Services\Auth;
use ChalkNorris\Services\ChalkExchange;
use ChalkNorris\Services\Mailer;

/** Teilen im Kollegium: Ordner freigeben (ansehen/bearbeiten) und Abläufe als Kopie senden. */
final class ShareApiController
{
    private const PERMISSIONS = ['view' => 'ansehen und kopieren', 'edit' => 'bearbeiten'];

    /** Freigeschaltete Lehrkraft per E-Mail finden (nicht man selbst). */
    private function colleague(Request $req): array
    {
        $email = mb_strtolower(trim($req->str('email', 190)));
        if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            throw new HttpException(422, 'Bitte gib eine gültige E-Mail-Adresse an.', ['email' => 'Bitte gib eine gültige E-Mail-Adresse an.']);
        }
        $u = Database::one("SELECT id, name, email FROM users WHERE LOWER(email) = ? AND status = 'active'", [$email]);
        if ($u === null) {
            throw new HttpException(404, 'Es gibt keine freigeschaltete Lehrkraft mit dieser E-Mail-Adresse.', ['email' => 'Keine freigeschaltete Lehrkraft mit dieser Adresse.']);
        }
        if ((int) $u['id'] === (int) Auth::id()) {
            throw new HttpException(422, 'Das bist du selbst.', ['email' => 'Das bist du selbst.']);
        }
        return $u;
    }

    private function permission(Request $req): string
    {
        $p = (string) $req->input('permission', 'view');
        if (!isset(self::PERMISSIONS[$p])) {
            throw new HttpException(422, 'Unbekanntes Recht.');
        }
        return $p;
    }

    public function members(Request $req, string $id): Response
    {
        $folder = Access::folder((int) $id);
        return Response::json(['members' => $this->list((int) $folder['id'])]);
    }

    private function list(int $folderId): array
    {
        $rows = Database::all(
            'SELECT u.id, u.name, u.email, m.permission FROM folder_members m JOIN users u ON u.id = m.user_id
             WHERE m.folder_id = ? ORDER BY u.name',
            [$folderId]
        );
        return array_map(static fn ($r) => ['id' => (int) $r['id'], 'name' => $r['name'], 'email' => $r['email'], 'permission' => $r['permission']], $rows);
    }

    public function addMember(Request $req, string $id): Response
    {
        $folder = Access::folder((int) $id);
        $u = $this->colleague($req);
        $perm = $this->permission($req);
        $exists = Database::value('SELECT 1 FROM folder_members WHERE folder_id = ? AND user_id = ?', [$folder['id'], $u['id']]) !== null;
        Database::run(
            'INSERT INTO folder_members (folder_id, user_id, permission) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE permission = VALUES(permission)',
            [$folder['id'], $u['id'], $perm]
        );
        Database::run('UPDATE folders SET is_shared = 1 WHERE id = ?', [$folder['id']]);
        if (!$exists) {
            Mailer::sendTemplate($u['email'], 'folder_shared', [
                'name' => $u['name'], 'owner' => Auth::user()['name'], 'folder' => $folder['name'],
                'permission' => self::PERMISSIONS[$perm], 'link' => url('/?view=folder&folder=' . (int) $folder['id']),
            ]);
        }
        return Response::json(['ok' => true, 'members' => $this->list((int) $folder['id']), 'message' => $exists ? 'Recht geändert.' : $u['name'] . ' hat jetzt Zugriff.']);
    }

    public function updateMember(Request $req, string $id, string $userId): Response
    {
        $folder = Access::folder((int) $id);
        Database::run('UPDATE folder_members SET permission = ? WHERE folder_id = ? AND user_id = ?', [$this->permission($req), $folder['id'], (int) $userId]);
        return Response::json(['ok' => true, 'members' => $this->list((int) $folder['id'])]);
    }

    /** Besitzerin entfernt ein Mitglied – oder ein Mitglied verlässt den Ordner selbst. */
    public function removeMember(Request $req, string $id, string $userId): Response
    {
        $me = (int) Auth::id();
        $fid = (int) $id;
        if ((int) $userId === $me) {
            $deleted = Database::run('DELETE FROM folder_members WHERE folder_id = ? AND user_id = ?', [$fid, $me])->rowCount();
            if ($deleted === 0) {
                throw new HttpException(404, 'Ordner nicht gefunden.');
            }
            return Response::json(['ok' => true, 'message' => 'Du hast den geteilten Ordner verlassen.']);
        }
        $folder = Access::folder($fid);
        Database::run('DELETE FROM folder_members WHERE folder_id = ? AND user_id = ?', [$folder['id'], (int) $userId]);
        $left = $this->list((int) $folder['id']);
        if ($left === []) {
            Database::run('UPDATE folders SET is_shared = 0 WHERE id = ?', [$folder['id']]);
        }
        return Response::json(['ok' => true, 'members' => $left]);
    }

    /** Kopie eines Ablaufs an eine Kollegin schicken (landet in ihrer Bibliothek, ohne Ordner). */
    public function sendDeck(Request $req, string $id): Response
    {
        $deck = Access::deck((int) $id, false, 'view');
        $u = $this->colleague($req);
        $r = ChalkExchange::copyDeck($deck, (int) $u['id'], null, (string) $deck['title']);
        Mailer::sendTemplate($u['email'], 'deck_sent', [
            'name' => $u['name'], 'sender' => Auth::user()['name'], 'title' => $deck['title'],
            'note' => mb_substr(trim($req->str('note', 500)), 0, 500), 'link' => url('/edit/' . $r['id']),
        ]);
        return Response::json(['ok' => true, 'message' => 'Kopie an ' . $u['name'] . ' geschickt.']);
    }
}
