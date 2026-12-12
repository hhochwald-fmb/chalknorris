<!DOCTYPE html>
<html lang="de">
<head>
<?= \ChalkNorris\Core\View::partial('partials/head', get_defined_vars()) ?>
</head>
<body class="auth">
<div class="auth-board" aria-hidden="true">
    <div class="auth-board-inner">
        <img class="auth-logo" src="<?= e(asset('img/logo-full.png')) ?>" alt="" width="240" height="240">
        <p class="auth-claim">Deine Tafel für Beamer,<br>Display und iPad.</p>
        <ul class="auth-points">
            <li><?= icon('list-todo') ?> Stundenablauf, der von selbst weiterläuft</li>
            <li><?= icon('presentation') ?> Screens als Ablauf präsentieren</li>
            <li><?= icon('qr-code') ?> Abstimmen per QR-Code – ohne Konto</li>
            <li><?= icon('shield-check') ?> Alles auf dem Schulserver, ohne Dritte</li>
        </ul>
        <div class="chalk-line"></div>
    </div>
</div>
<main id="main" class="auth-main">
    <div class="auth-card">
        <a href="/" class="auth-mobile-logo"><?= \ChalkNorris\Core\View::partial('partials/logo') ?></a>
        <?= $content ?>
    </div>
    <footer class="auth-footer">
        <a href="/datenschutz">Datenschutz</a>
        <a href="/impressum">Impressum</a>
    </footer>
</main>
</body>
</html>
