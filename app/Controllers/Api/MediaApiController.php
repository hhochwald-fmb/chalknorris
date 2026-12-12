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
