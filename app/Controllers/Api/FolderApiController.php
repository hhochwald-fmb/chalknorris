<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers\Api;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Services\Access;
use ChalkNorris\Services\Auth;
use ChalkNorris\Services\FolderService;

final class FolderApiController
{
    private function name(Request $req): string
    {
        $name = $req->str('name', 120);
        if ($name === '') {
            throw new HttpException(422, 'Bitte gib einen Ordnernamen an.', ['name' => 'Bitte gib einen Namen an.']);
        }
        return $name;
    }

    private function color(Request $req): string
    {
        $c = $req->str('color', 20);
        return in_array($c, FolderService::COLORS, true) ? $c : '';
    }

    public function create(Request $req): Response
    {
        $parent = Access::folderIdOrNull($req->input('parent_id'), false);
        $uid = (int) Auth::id();
        $order = (int) Database::value('SELECT COALESCE(MAX(sort_order), 0) + 1 FROM folders WHERE user_id = ? AND parent_id <=> ?', [$uid, $parent]);
        $id = Database::insert('folders', [
            'user_id' => $uid, 'parent_id' => $parent, 'name' => $this->name($req),
            'color' => $this->color($req) ?: null, 'sort_order' => $order,
        ]);
        return Response::json(['ok' => true, 'id' => $id], 201);
    }

    public function update(Request $req, string $id): Response
    {
        $folder = Access::folder((int) $id);
        $data = $req->all();
        $set = [];
        $params = [];
        if (array_key_exists('name', $data)) {
            $set[] = 'name = ?';
            $params[] = $this->name($req);
        }
        if (array_key_exists('color', $data)) {
            $set[] = 'color = ?';
            $params[] = $this->color($req) ?: null;
        }
        if (array_key_exists('parent_id', $data)) {
            $parent = Access::folderIdOrNull($data['parent_id'], false);
            FolderService::assertNoCycle((int) $folder['id'], $parent, (int) Auth::id());
            $set[] = 'parent_id = ?';
            $params[] = $parent;
        }
        if (array_key_exists('sort_order', $data)) {
            $set[] = 'sort_order = ?';
            $params[] = (int) $data['sort_order'];
        }
        if ($set) {
            $params[] = $folder['id'];
            Database::run('UPDATE folders SET ' . implode(', ', $set) . ' WHERE id = ?', $params);
        }
        return Response::json(['ok' => true]);
    }

    /** Reihenfolge der Ordner einer Ebene: {"ids": [3, 1, 2]} */
    public function order(Request $req): Response
    {
        $ids = $req->input('ids');
        if (!is_array($ids)) {
            throw new HttpException(422, 'Ungültige Reihenfolge.');
        }
        foreach (array_values($ids) as $i => $id) {
            $f = Access::folder((int) $id);
            Database::run('UPDATE folders SET sort_order = ? WHERE id = ?', [$i, $f['id']]);
        }
        return Response::json(['ok' => true]);
    }

    public function delete(Request $req, string $id): Response
    {
        $folder = Access::folder((int) $id);
        FolderService::trash((int) $folder['id'], (int) Auth::id());
        return Response::json(['ok' => true, 'message' => 'Ordner in den Papierkorb gelegt.']);
    }

    public function restore(Request $req, string $id): Response
    {
        $folder = Access::folder((int) $id, true);
        if ($folder['deleted_at'] === null) {
            throw new HttpException(409, 'Der Ordner liegt nicht im Papierkorb.');
        }
        FolderService::restore($folder, (int) Auth::id());
        return Response::json(['ok' => true, 'message' => 'Ordner wiederhergestellt.']);
    }

    public function destroy(Request $req, string $id): Response
    {
        $folder = Access::folder((int) $id, true);
        if ($folder['deleted_at'] === null) {
            throw new HttpException(409, 'Lege den Ordner zuerst in den Papierkorb.');
        }
        FolderService::destroy((int) $folder['id'], (int) Auth::id());
        return Response::json(['ok' => true, 'message' => 'Ordner endgültig gelöscht.']);
    }
}
