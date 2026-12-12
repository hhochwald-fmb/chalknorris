<?php
declare(strict_types=1);

namespace ChalkNorris\Core;

/** Lädt config/config.php und erlaubt Zugriff per Punkt-Notation, z. B. Config::get('db.host'). */
final class Config
{
    private static array $data = [];

    public static function load(string $file): void
    {
        if (!is_file($file)) {
            throw new \RuntimeException('config/config.php fehlt – bitte aus config/config.example.php anlegen.');
        }
        self::$data = require $file;
    }

    /** Gesamte Konfiguration ersetzen (Installer). */
    public static function replace(array $data): void
    {
        self::$data = $data;
    }

    public static function set(string $key, mixed $value): void
    {
        self::$data[$key] = $value;
    }

    public static function get(string $key, mixed $default = null): mixed
    {
        $value = self::$data;
        foreach (explode('.', $key) as $part) {
            if (!is_array($value) || !array_key_exists($part, $value)) {
                return $default;
            }
            $value = $value[$part];
        }
        return $value;
    }

    public static function isDev(): bool
    {
        return self::get('env') === 'development';
    }
}
