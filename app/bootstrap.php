<?php
declare(strict_types=1);

// Gemeinsamer Einstieg für Web und CLI: Autoloader, Konfiguration, Fehlerbehandlung.

define('CN_ROOT', dirname(__DIR__));
define('CN_VERSION', trim((string) @file_get_contents(CN_ROOT . '/VERSION')) ?: '0.0.0');

spl_autoload_register(static function (string $class): void {
    $prefix = 'ChalkNorris\\';
    if (!str_starts_with($class, $prefix)) {
        return;
    }
    $file = CN_ROOT . '/app/' . str_replace('\\', '/', substr($class, strlen($prefix))) . '.php';
    if (is_file($file)) {
        require $file;
    }
});

require CN_ROOT . '/app/helpers.php';

// Ohne config.php ist ChalkNorris noch nicht eingerichtet: Web-Installer bzw. php bin/setup.php
define('CN_INSTALLED', is_file(CN_ROOT . '/config/config.php'));
if (CN_INSTALLED) {
    ChalkNorris\Core\Config::load(CN_ROOT . '/config/config.php');
}

date_default_timezone_set((string) ChalkNorris\Core\Config::get('timezone', 'Europe/Berlin'));
mb_internal_encoding('UTF-8');

if (ChalkNorris\Core\Config::isDev()) {
    ini_set('display_errors', '1');
    error_reporting(E_ALL);
} else {
    ini_set('display_errors', '0');
}
ini_set('log_errors', '1');
ini_set('error_log', CN_ROOT . '/storage/logs/php-error.log');
