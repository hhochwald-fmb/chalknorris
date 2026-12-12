<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers\Api;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Services\Access;
use ChalkNorris\Services\Auth;

/** Klassenlisten mit Vornamen oder Kürzeln (keine Nachnamen!). */
final class ClassListApiController
{
    public const MAX_NAMES = 60;

    private function toArray(array $row): array
    {
        return ['id' => (int) $row['id'], 'name' => $row['name'], 'names' => json_decode((string) $row['names'], true) ?: []];
    }

    /** Namen aus Liste oder Text (ein Name pro Zeile) bereinigen. */
    private function names(mixed $input): array
    {
        if (is_string($input)) {
            $input = preg_split('/\r\n|\r|\n|;/', $input) ?: [];
        }
        if (!is_array($input)) {
            return [];
        }
        $out = [];
        foreach ($input as $n) {
            $n = mb_substr(trim(preg_replace('/\s+/u', ' ', (string) $n) ?? ''), 0, 40);
            if ($n !== '' && !in_array($n, $out, true)) {
                $out[] = $n;
            }
        }
        if (count($out) > self::MAX_NAMES) {
            throw new HttpException(422, 'Eine Klassenliste kann höchstens ' . self::MAX_NAMES . ' Namen enthalten.', ['names' => 'Höchstens ' . self::MAX_NAMES . ' Namen.']);
        }
        return $out;
    }

    public function index(Request $req): Response
    {
        $rows = Database::all('SELECT * FROM class_lists WHERE user_id = ? ORDER BY name', [Auth::id()]);
        return Response::json(['lists' => array_map([$this, 'toArray'], $rows)]);
    }

    public function create(Request $req): Response
    {
        $name = $req->str('name', 120);
        if ($name === '') {
            throw new HttpException(422, 'Bitte gib einen Namen für die Liste an.', ['name' => 'Bitte gib einen Namen an, z. B. „9b“.']);
        }
        $id = Database::insert('class_lists', [
            'user_id' => Auth::id(), 'name' => $name,
            'names' => json_encode($this->names($req->input('names', [])), JSON_UNESCAPED_UNICODE),
        ]);
        return Response::json($this->toArray(Access::classList($id)), 201);
    }

    public function update(Request $req, string $id): Response
    {
        $list = Access::classList((int) $id);
        $name = array_key_exists('name', $req->all()) ? $req->str('name', 120) : $list['name'];
        if ($name === '') {
            throw new HttpException(422, 'Bitte gib einen Namen für die Liste an.', ['name' => 'Bitte gib einen Namen an.']);
        }
        $names = array_key_exists('names', $req->all()) ? $this->names($req->input('names')) : json_decode((string) $list['names'], true);
        Database::run('UPDATE class_lists SET name = ?, names = ? WHERE id = ?', [$name, json_encode($names, JSON_UNESCAPED_UNICODE), $list['id']]);
        return Response::json($this->toArray(Access::classList((int) $id)));
    }

    public function delete(Request $req, string $id): Response
    {
        $list = Access::classList((int) $id);
        Database::run('DELETE FROM class_lists WHERE id = ?', [$list['id']]);
        return Response::json(['ok' => true, 'message' => 'Klassenliste gelöscht.']);
    }
}
