<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;

/**
 * Profilbild oder Icon-Avatar. Gespeichert in users.avatar:
 *   null                → Initialen aus dem Namen
 *   "icon:rocket:blue"  → Icon aus der Auswahl in einer Farbe (kein Foto nötig)
 *   "img:<datei>"       → hochgeladenes Bild, quadratisch, max. 256 px, in storage/avatars
 * Bilder werden mit GD neu kodiert (entfernt Metadaten wie Standort); ohne GD nur geprüfte PNG/JPEG/WebP.
 */
final class Avatar
{
    public const ICONS = ['atom', 'flask-conical', 'microscope', 'telescope', 'magnet', 'zap', 'rocket', 'globe', 'book-open',
        'palette', 'music', 'trophy', 'bike', 'coffee', 'sun', 'moon', 'star', 'heart', 'smile', 'leaf', 'sprout', 'mountain',
        'anchor', 'feather', 'crown', 'cat', 'dog', 'rabbit', 'bird', 'fish', 'ghost', 'pizza'];
    public const COLORS = ['yellow', 'orange', 'red', 'pink', 'purple', 'blue', 'teal', 'green', 'gray', 'dark'];
    public const MAX_BYTES = 2 * 1024 * 1024;
    private const SIZE = 256;

    public static function dir(): string
    {
        return CN_ROOT . '/storage/avatars';
    }

    /** Darstellung für Views/JSON: ['type' => 'img'|'icon'|'initials', …]. */
    public static function describe(array $user): array
    {
        $v = (string) ($user['avatar'] ?? '');
        if (str_starts_with($v, 'img:')) {
            return ['type' => 'img', 'url' => '/avatar/' . (int) $user['id'] . '?v=' . substr(md5($v), 0, 8)];
        }
        if (preg_match('/^icon:([a-z0-9-]+):([a-z]+)$/', $v, $m) && in_array($m[1], self::ICONS, true) && in_array($m[2], self::COLORS, true)) {
            return ['type' => 'icon', 'icon' => $m[1], 'color' => $m[2]];
        }
        return ['type' => 'initials', 'text' => self::initials((string) ($user['name'] ?? ''))];
    }

    public static function initials(string $name): string
    {
        $parts = preg_split('/[\s\-_.]+/u', trim($name), -1, PREG_SPLIT_NO_EMPTY) ?: [];
        $first = mb_substr($parts[0] ?? '?', 0, 1);
        $last = count($parts) > 1 ? mb_substr((string) end($parts), 0, 1) : '';
        return mb_strtoupper($first . $last);
    }

    public static function setIcon(int $userId, string $icon, string $color): void
    {
        if (!in_array($icon, self::ICONS, true) || !in_array($color, self::COLORS, true)) {
            throw new HttpException(422, 'Dieses Icon gibt es nicht.');
        }
        self::replace($userId, "icon:$icon:$color");
    }

    public static function clear(int $userId): void
    {
        self::replace($userId, null);
    }

    /** Hochgeladenes Bild prüfen, quadratisch zuschneiden, verkleinern und ablegen. */
    public static function setImage(int $userId, string $tmpPath): void
    {
        $size = (int) @filesize($tmpPath);
        if ($size <= 0 || $size > self::MAX_BYTES) {
            throw new HttpException(413, 'Das Bild ist zu groß (höchstens 2 MB).');
        }
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($tmpPath) ?: '';
        $ext = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'][$mime] ?? null;
        $info = @getimagesize($tmpPath);
        if ($ext === null || $info === false || $info[0] < 16 || $info[1] < 16 || $info[0] * $info[1] > 40_000_000) {
            throw new HttpException(415, 'Bitte ein Bild als JPG, PNG oder WebP hochladen.');
        }
        if (!is_dir(self::dir())) {
            mkdir(self::dir(), 0770, true);
        }
        $name = bin2hex(random_bytes(12));
        if (function_exists('imagecreatetruecolor')) {
            $src = match ($ext) {
                'jpg' => @imagecreatefromjpeg($tmpPath),
                'png' => @imagecreatefrompng($tmpPath),
                'webp' => function_exists('imagecreatefromwebp') ? @imagecreatefromwebp($tmpPath) : false,
            };
            if ($src === false) {
                throw new HttpException(415, 'Das Bild konnte nicht gelesen werden.');
            }
            $w = imagesx($src);
            $h = imagesy($src);
            $side = min($w, $h);
            $out = imagecreatetruecolor(self::SIZE, self::SIZE);
            imagefill($out, 0, 0, imagecolorallocate($out, 255, 255, 255));
            imagecopyresampled($out, $src, 0, 0, intdiv($w - $side, 2), intdiv($h - $side, 2), self::SIZE, self::SIZE, $side, $side);
            $file = "$name.jpg";
            imagejpeg($out, self::dir() . "/$file", 86);
        } else {
            // TODO(Entscheidung): ohne GD wird das Bild unverändert (aber geprüft) gespeichert
            $file = "$name.$ext";
            if (!copy($tmpPath, self::dir() . "/$file")) {
                throw new HttpException(500, 'Das Bild konnte nicht gespeichert werden.');
            }
        }
        self::replace($userId, "img:$file");
    }

    /** Pfad und MIME-Typ des Bildes einer Person (für die Auslieferung) oder null. */
    public static function file(int $userId): ?array
    {
        $v = (string) Database::value('SELECT avatar FROM users WHERE id = ?', [$userId]);
        if (!str_starts_with($v, 'img:')) {
            return null;
        }
        $file = basename(substr($v, 4));
        $path = self::dir() . '/' . $file;
        $mime = ['jpg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp'][pathinfo($file, PATHINFO_EXTENSION)] ?? null;
        return is_file($path) && $mime ? ['path' => $path, 'mime' => $mime] : null;
    }

    /** Neuen Wert setzen und ein altes Bild löschen. */
    private static function replace(int $userId, ?string $value): void
    {
        $old = self::file($userId);
        Database::run('UPDATE users SET avatar = ? WHERE id = ?', [$value, $userId]);
        if ($old !== null && ($value === null || !str_ends_with($value, basename($old['path'])))) {
            @unlink($old['path']);
        }
    }

    /** Beim Löschen eines Kontos (vor dem DELETE aufrufen). */
    public static function deleteFiles(int $userId): void
    {
        $old = self::file($userId);
        if ($old !== null) {
            @unlink($old['path']);
        }
    }
}
