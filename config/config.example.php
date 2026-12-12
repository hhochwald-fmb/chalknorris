<?php
// Kopiere diese Datei nach config/config.php und passe die Werte an.
// config.php gehört NICHT ins Git.
return [
    'env'      => 'production',            // 'development' zeigt Fehlerdetails und loggt Mails in eine Datei
    'base_url' => 'https://chalknorris.example-schule.de',
    'app_secret' => 'BITTE-ERSETZEN-durch-64-zufaellige-Zeichen', // z. B. php -r "echo bin2hex(random_bytes(32));"
    'timezone' => 'Europe/Berlin',

    'db' => [
        'host'     => 'localhost',
        'port'     => 3306,
        'name'     => 'chalknorris',
        'user'     => 'chalknorris',
        'password' => '',
    ],

    // Kann auch unter Administration → E-Mail eingestellt (und getestet) werden; das hat dann Vorrang.
    'mail' => [
        'transport'  => 'smtp',               // 'smtp' oder 'log' (schreibt nach storage/logs/mail.log)
        'host'       => 'smtp.example-schule.de',
        'port'       => 587,
        'encryption' => 'tls',                // 'tls', 'ssl' oder ''
        'username'   => '',
        'password'   => '',
        'from'       => 'chalknorris@example-schule.de',
        'from_name'  => 'ChalkNorris',
    ],

    // Session-Cookie nur über HTTPS senden. In Produktion immer true.
    'cookie_secure' => true,
];
