<?php
declare(strict_types=1);

// Tests laufen gegen eine eigene Datenbank (Standard: <db.name>_test), Mails werden nicht verschickt.

require dirname(__DIR__) . '/app/bootstrap.php';

use ChalkNorris\Core\Config;

Config::set('db', array_merge((array) Config::get('db'), [
    'name' => getenv('CN_TEST_DB') ?: Config::get('db.name') . '_test',
]));
Config::set('mail', array_merge((array) Config::get('mail'), ['transport' => 'null']));

spl_autoload_register(static function (string $class): void {
    $prefix = 'ChalkNorris\\Tests\\';
    if (str_starts_with($class, $prefix)) {
        $file = CN_ROOT . '/tests/' . str_replace('\\', '/', substr($class, strlen($prefix))) . '.php';
        if (is_file($file)) {
            require $file;
        }
    }
});
