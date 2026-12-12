<?php
declare(strict_types=1);

namespace ChalkNorris\Core;

/** Synchronizer-Token pro Sitzung; Prüfung über Header X-CSRF-Token oder Formularfeld _csrf. */
final class Csrf
{
    public static function token(): string
    {
        $t = Session::get('_csrf');
        if (!is_string($t) || $t === '') {
            $t = bin2hex(random_bytes(32));
            Session::set('_csrf', $t);
        }
        return $t;
    }

    public static function check(Request $req): bool
    {
        $sent = $req->header('X-CSRF-Token') ?? ($req->post['_csrf'] ?? null);
        $expected = Session::get('_csrf');
        return is_string($sent) && is_string($expected) && $expected !== '' && hash_equals($expected, $sent);
    }
}
