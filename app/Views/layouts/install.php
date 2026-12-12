<!DOCTYPE html>
<html lang="de">
<head>
<?= \ChalkNorris\Core\View::partial('partials/head', get_defined_vars()) ?>
</head>
<body class="auth install">
<div class="auth-board" aria-hidden="true">
    <div class="auth-board-inner">
        <img class="auth-logo" src="<?= e(asset('img/logo-full.png')) ?>" alt="" width="240" height="240">
        <p class="auth-claim">ChalkNorris einrichten</p>
        <ul class="auth-points">
            <li><?= icon('shield-check') ?> Alles auf eurem Server, ohne Dritte</li>
            <li><?= icon('database') ?> Braucht nur PHP und MySQL/MariaDB</li>
            <li><?= icon('clock') ?> Dauert etwa fünf Minuten</li>
        </ul>
        <div class="chalk-line"></div>
    </div>
</div>
<main id="main" class="auth-main">
    <div class="auth-card install-card">
        <?= $content ?>
    </div>
</main>
</body>
</html>
