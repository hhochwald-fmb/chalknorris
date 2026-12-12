<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers;

use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Services\Access;
use ChalkNorris\Services\Avatar;
use ChalkNorris\Services\DeckService;
use ChalkNorris\Services\MediaService;

/** Uploads und Vorschaubilder liegen außerhalb des Webroots und werden nur nach Rechteprüfung ausgeliefert. */
final class FileController
{
    public function media(Request $req, string $id): Response
    {
        $m = Access::mediaForView((int) $id);
        return MediaService::serveFile(MediaService::dir() . '/' . basename((string) $m['path']), (string) $m['mime'], (string) $m['original_name']);
    }

    /**
     * Profilbild. Sehen dürfen es angemeldete Personen (wie den Namen, z. B. in geteilten Ordnern).
     * TODO(Entscheidung): ggf. auf Personen mit gemeinsamen Ordnern beschränken.
     */
    public function avatar(Request $req, string $id): Response
    {
        $f = Avatar::file((int) $id);
        if ($f === null) {
            throw new HttpException(404, 'Kein Profilbild.');
        }
        return MediaService::serveFile($f['path'], $f['mime']);
    }

    public function thumb(Request $req, string $id): Response
    {
        $s = Access::screen((int) $id, true, 'view');
        $v = (string) $s['thumbnail_path'];
        if ($v === '') {
            throw new HttpException(404, 'Kein Vorschaubild.');
        }
        $mime = str_starts_with($v, 'png') ? 'image/png' : (str_starts_with($v, 'jpg') ? 'image/jpeg' : 'image/webp');
        return MediaService::serveFile(DeckService::thumbPath((int) $s['id']), $mime);
    }
}
