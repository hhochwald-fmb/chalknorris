<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers\Api;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Services\Access;
use ChalkNorris\Services\Auth;
use ChalkNorris\Services\MediaService;

final class MediaApiController
{
    public function index(Request $req): Response
    {
        $uid = (int) Auth::id();
        $type = (string) ($req->query['type'] ?? '');
        $params = [$uid];
        $where = 'user_id = ?';
        if (in_array($type, ['image', 'pdf', 'video', 'audio', 'html'], true)) {
            $where .= ' AND type = ?';
            $params[] = $type;
        }
        $rows = Database::all("SELECT id, type, original_name, size_bytes, mime, created_at FROM media WHERE $where ORDER BY id DESC LIMIT 500", $params);
        foreach ($rows as &$r) {
            $r['id'] = (int) $r['id'];
            $r['size_bytes'] = (int) $r['size_bytes'];
            $r['url'] = '/media/' . $r['id'];
        }
        unset($r);
        return Response::json([
            'media' => $rows,
            'used_bytes' => MediaService::usedBytes($uid),
            'quota_bytes' => MediaService::quotaBytes($uid),
        ]);
    }

    /**
     * „Meine Hintergründe“: eigene Bilder, die schon einmal als Screen-Hintergrund benutzt wurden
     * (in eigenen oder geteilten Abläufen), zuletzt benutzte zuerst. Abgeleitet aus den Screens – keine
     * eigene Liste, die gepflegt werden müsste.
     */
    public function backgrounds(Request $req): Response
    {
        $uid = (int) Auth::id();
        $rows = Database::all(
            "SELECT m.id, m.original_name, MAX(s.updated_at) AS last_used
               FROM screens s
               JOIN media m ON m.id = CAST(JSON_UNQUOTE(JSON_EXTRACT(s.background, '$.mediaId')) AS UNSIGNED)
              WHERE JSON_UNQUOTE(JSON_EXTRACT(s.background, '$.type')) = 'image'
                AND s.deleted_at IS NULL
                AND m.user_id = ? AND m.type = 'image'
              GROUP BY m.id, m.original_name
              ORDER BY last_used DESC
              LIMIT 24",
            [$uid]
        );
        return Response::json(['media' => array_map(static fn ($r) => [
            'id' => (int) $r['id'],
            'original_name' => $r['original_name'],
            'url' => '/media/' . (int) $r['id'],
        ], $rows)]);
    }

    public function upload(Request $req): Response
    {
        if (!isset($_FILES['file'])) {
            throw new HttpException(422, 'Es wurde keine Datei übertragen.');
        }
        return Response::json(MediaService::upload((int) Auth::id(), $_FILES['file']), 201);
    }

    public function delete(Request $req, string $id): Response
    {
        MediaService::delete(Access::media((int) $id));
        return Response::json(['ok' => true, 'message' => 'Datei gelöscht.']);
    }
}
