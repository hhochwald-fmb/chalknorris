<body class="vote-page" data-code="<?= e($code) ?>">
<header class="vote-head">
    <img src="<?= e(asset('img/logo-mark.png')) ?>" alt="" class="vote-logo" width="36" height="36">
    <span class="vote-brand">ChalkNorris</span>
    <span class="vote-anon"><svg class="icon" aria-hidden="true"><use href="<?= e(asset('icons/sprite.svg')) ?>#i-shield-check"></use></svg>anonym</span>
</header>
<main class="vote-main" data-role="main" aria-live="polite">
    <noscript><p class="vote-note">Bitte schalte JavaScript ein, um abzustimmen.</p></noscript>
</main>
<footer class="vote-foot">
    <a href="/datenschutz">Datenschutz</a> · <a href="/impressum">Impressum</a>
</footer>
</body>
