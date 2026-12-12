<?php $u = \ChalkNorris\Services\Auth::user(); ?>
<!DOCTYPE html>
<html lang="de">
<head>
<?= \ChalkNorris\Core\View::partial('partials/head', get_defined_vars()) ?>
</head>
<body class="app">
<a class="skip-link" href="#main">Zum Inhalt springen</a>
<header class="topbar">
    <a href="/" class="topbar-brand" aria-label="ChalkNorris – zur Bibliothek"><?= \ChalkNorris\Core\View::partial('partials/logo') ?></a>
    <?php if ($u): ?>
    <nav class="topbar-nav" aria-label="Hauptnavigation">
        <a href="/" class="nav-link"><?= icon('layout-grid') ?><span>Bibliothek</span></a>
        <?php if ($u['role'] === 'admin'): ?>
        <a href="/admin" class="nav-link"><?= icon('shield-check') ?><span>Administration</span></a>
        <?php endif; ?>
    </nav>
    <div class="topbar-user">
        <a href="/konto" class="nav-link nav-user" title="Mein Konto"><span data-role="my-avatar"><?= avatar_html($u) ?></span><span data-role="my-name"><?= e($u['name']) ?></span></a>
        <form method="post" action="/logout">
            <?= csrf_field() ?>
            <button type="submit" class="btn btn-ghost btn-icon" title="Abmelden" aria-label="Abmelden"><?= icon('log-out') ?></button>
        </form>
    </div>
    <?php endif; ?>
</header>
<main id="main" class="main">
<?= $content ?>
</main>
<footer class="footer">
    <a href="/datenschutz">Datenschutz</a>
    <a href="/impressum">Impressum</a>
</footer>
<div class="toasts" aria-live="polite"></div>
</body>
</html>
