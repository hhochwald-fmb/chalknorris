<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;

/**
 * Auskunft/Datenübertragbarkeit (Art. 15 und 20 DSGVO): alle Daten eines Kontos als ZIP.
 * Enthält daten.json (vollständig, maschinenlesbar), je Ablauf eine .chalk-Datei zum Wieder-Importieren
 * und die eigenen Medien. Keine Passwort-Hashes, keine Tokens, keine Geräte-Hashes von Abstimmungen.
 */
final class DataExport
{
    /** Baut das ZIP und liefert den Pfad einer temporären Datei. */
    public static function build(int $userId): string
    {
        $user = Database::one(
            'SELECT id, name, avatar, email, role, status, email_verified_at, privacy_accepted_at, approved_at, last_login_at,
                    storage_quota_mb, preferences, created_at, updated_at FROM users WHERE id = ?',
            [$userId]
        );
        if (!$user) {
            throw new HttpException(404, 'Konto nicht gefunden.');
        }

        $decks = Database::all('SELECT * FROM decks WHERE user_id = ? AND deleted_at IS NULL ORDER BY id', [$userId]);
        $outDecks = [];
        foreach ($decks as $d) {
            $screens = Database::all(
                'SELECT id, position, title, duration_sec, transition, on_enter, background, content, created_at, updated_at
                 FROM screens WHERE deck_id = ? AND deleted_at IS NULL ORDER BY position, id',
                [$d['id']]
            );
            foreach ($screens as &$s) {
                foreach (['on_enter', 'background', 'content'] as $k) {
                    $s[$k] = self::json($s[$k]);
                }
                $s['todo_lists'] = self::todoLists((int) $s['id']);
                $s['polls'] = self::polls((int) $s['id']);
            }
            unset($s);
            $d['settings'] = self::json($d['settings']);
            unset($d['user_id']);
            $d['screens'] = $screens;
            $outDecks[] = $d;
        }

        $folders = Database::all('SELECT id, parent_id, name, color, sort_order, is_shared, created_at, updated_at FROM folders WHERE user_id = ? AND deleted_at IS NULL ORDER BY id', [$userId]);
        foreach ($folders as &$f) {
            // Mit wem geteilt (nur Namen, keine E-Mail-Adressen anderer Personen)
            $f['shared_with'] = Database::all(
                'SELECT u.name, fm.permission, fm.created_at FROM folder_members fm JOIN users u ON u.id = fm.user_id WHERE fm.folder_id = ? ORDER BY u.name',
                [$f['id']]
            );
        }
        unset($f);

        $media = Database::all('SELECT id, type, original_name, path, size_bytes, mime, created_at FROM media WHERE user_id = ? ORDER BY id', [$userId]);
        $classLists = Database::all('SELECT id, name, names, created_at, updated_at FROM class_lists WHERE user_id = ? ORDER BY id', [$userId]);
        foreach ($classLists as &$c) {
            $c['names'] = self::json($c['names']);
        }
        unset($c);

        $data = [
            'format' => 'chalknorris-datenauskunft',
            'version' => 1,
            'erstellt' => date('c'),
            'konto' => ['preferences' => self::json($user['preferences'])] + $user,
            'ordner' => $folders,
            'geteilt_mit_mir' => Database::all(
                'SELECT f.name AS ordner, u.name AS besitzer, fm.permission, fm.created_at
                 FROM folder_members fm JOIN folders f ON f.id = fm.folder_id JOIN users u ON u.id = f.user_id
                 WHERE fm.user_id = ? AND f.deleted_at IS NULL ORDER BY f.name',
                [$userId]
            ),
            'ablaeufe' => $outDecks,
            'klassenlisten' => $classLists,
            'medien' => array_map(static fn (array $m): array => array_diff_key($m, ['path' => 1]) + ['datei' => self::mediaName($m)], $media),
            'protokoll' => array_map(static function (array $a): array {
                $a['details'] = self::json($a['details']);
                return $a;
            }, Database::all('SELECT action, target_type, target_id, details, created_at FROM audit_log WHERE user_id = ? ORDER BY id', [$userId])),
        ];

        $tmp = ChalkExchange::tmpFile('datenexport');
        $zip = new \ZipArchive();
        if ($zip->open($tmp, \ZipArchive::CREATE | \ZipArchive::OVERWRITE) !== true) {
            throw new HttpException(500, 'Die Exportdatei konnte nicht angelegt werden.');
        }
        $zip->addFromString('LIESMICH.txt', self::readme($user, count($outDecks), count($media)));
        $zip->addFromString('daten.json', (string) json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));

        $chalkFiles = [];
        $used = [];
        foreach ($decks as $d) {
            $path = ChalkExchange::export($d);
            $chalkFiles[] = $path;
            $name = self::unique('ablaeufe/' . ChalkExchange::fileName((string) $d['title']), $used);
            $zip->addFile($path, $name);
        }
        foreach ($media as $m) {
            $file = MediaService::dir() . '/' . basename((string) $m['path']);
            if (is_file($file)) {
                $zip->addFile($file, 'medien/' . self::mediaName($m));
            }
        }
        $avatar = Avatar::file($userId);
        if ($avatar !== null) {
            $zip->addFile($avatar['path'], 'profilbild.' . pathinfo($avatar['path'], PATHINFO_EXTENSION));
        }
        $zip->close();
        foreach ($chalkFiles as $p) {
            @unlink($p);
        }
        return $tmp;
    }

    private static function todoLists(int $screenId): array
    {
        $lists = Database::all('SELECT id, widget_uid, mode, settings FROM todo_lists WHERE screen_id = ?', [$screenId]);
        foreach ($lists as &$l) {
            $l['settings'] = self::json($l['settings']);
            $l['steps'] = Database::all(
                'SELECT position, title, description, duration_sec, start_time, social_form, linked_screen_id, is_break, sound, warn_before
                 FROM todo_steps WHERE todo_list_id = ? ORDER BY position, id',
                [$l['id']]
            );
        }
        return $lists;
    }

    /** Abstimmungen mit zusammengefassten (anonymen) Ergebnissen – ohne Geräte-Hashes. */
    private static function polls(int $screenId): array
    {
        $polls = Database::all('SELECT id, widget_uid, questions, settings, status, opened_at, closed_at FROM polls WHERE screen_id = ?', [$screenId]);
        foreach ($polls as &$p) {
            $p['questions'] = self::json($p['questions']);
            $p['settings'] = self::json($p['settings']);
            $p['results'] = array_map(static fn (array $r): array => [
                'question' => (int) $r['question_index'],
                'answer' => self::json($r['answer']),
                'count' => (int) $r['n'],
            ], Database::all(
                'SELECT question_index, answer, COUNT(*) AS n FROM poll_votes WHERE poll_id = ? AND hidden = 0
                 GROUP BY question_index, answer ORDER BY question_index, n DESC',
                [$p['id']]
            ));
        }
        return $polls;
    }

    private static function json(mixed $v): mixed
    {
        return $v === null ? null : json_decode((string) $v, true);
    }

    private static function mediaName(array $m): string
    {
        $name = preg_replace('/[^\p{L}\p{N} ._()-]+/u', '_', (string) $m['original_name']) ?: 'datei';
        return (int) $m['id'] . '-' . mb_substr($name, 0, 120);
    }

    private static function unique(string $name, array &$used): string
    {
        $base = preg_replace('/\.chalk$/', '', $name);
        $candidate = $name;
        for ($i = 2; isset($used[$candidate]); $i++) {
            $candidate = $base . " ($i).chalk";
        }
        $used[$candidate] = true;
        return $candidate;
    }

    private static function readme(array $user, int $decks, int $media): string
    {
        return "ChalkNorris – deine gespeicherten Daten\n"
            . "========================================\n\n"
            . 'Konto: ' . $user['name'] . "\n"
            . 'Erstellt am: ' . date('d.m.Y H:i') . "\n\n"
            . "Inhalt:\n"
            . "- daten.json: alle zu deinem Konto gespeicherten Daten (Konto, Ordner, Freigaben,\n"
            . "  Abläufe mit Screens und Todo-Listen, Abstimmungen mit zusammengefassten Ergebnissen,\n"
            . "  Klassenlisten, Medienliste, Protokolleinträge zu deinen Aktionen).\n"
            . "- ablaeufe/: $decks Abläufe als .chalk-Dateien. Diese kannst du in ChalkNorris\n"
            . "  (auch auf einem anderen Server) über „Importieren“ wieder einlesen.\n"
            . "  Hinweis: Namen aus Klassenlisten sind in den .chalk-Dateien absichtlich entfernt.\n"
            . "- medien/: $media hochgeladene Dateien.\n\n"
            . "Nicht enthalten: dein Passwort (nur als nicht umkehrbarer Hash gespeichert),\n"
            . "Anmelde-Token und technische Kennungen von Abstimmungsgeräten.\n";
    }
}
