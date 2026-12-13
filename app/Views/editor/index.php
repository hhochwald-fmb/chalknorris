<body class="editor-page" data-deck="<?= (int) $deckId ?>">
<header class="ed-top">
    <a href="/" class="ed-back" data-action="back" title="Zur Bibliothek" aria-label="Zur Bibliothek">
        <?= icon('chevron-left') ?>
        <img src="<?= e(asset('img/logo-mark.png')) ?>" alt="" width="32" height="32">
    </a>
    <input class="ed-title" data-role="deck-title" type="text" maxlength="200" aria-label="Titel des Ablaufs" value="<?= e($title) ?>">
    <div class="ed-status" data-role="status" data-state="saved" aria-live="polite"><?= icon('circle-check') ?><span>Gespeichert</span></div>

    <div class="ed-nav">
        <button type="button" class="btn btn-icon btn-ghost" data-action="prev-screen" title="Vorheriger Screen (Bild ↑)" aria-label="Vorheriger Screen"><?= icon('chevron-left') ?></button>
        <span data-role="screen-pos" class="ed-pos">Screen 1</span>
        <button type="button" class="btn btn-icon btn-ghost" data-action="next-screen" title="Nächster Screen (Bild ↓)" aria-label="Nächster Screen"><?= icon('chevron-right') ?></button>
    </div>

    <div class="ed-actions">
        <button type="button" class="btn btn-icon btn-ghost" data-action="undo" title="Rückgängig (Strg+Z)" aria-label="Rückgängig"><?= icon('undo-2') ?></button>
        <button type="button" class="btn btn-icon btn-ghost" data-action="redo" title="Wiederholen (Strg+Umschalt+Z)" aria-label="Wiederholen"><?= icon('redo-2') ?></button>
        <button type="button" class="btn btn-icon btn-ghost" data-action="paste" title="Kopiertes Widget einfügen (Strg+V)" aria-label="Kopiertes Widget einfügen" hidden><?= icon('clipboard-paste') ?></button>
        <span class="ed-sep"></span>
        <button type="button" class="btn btn-ghost" data-action="background" data-panel-toggle="background" aria-pressed="false" title="Hintergrund und Design (H)"><?= icon('wallpaper') ?><span class="hide-sm">Hintergrund</span></button>
        <button type="button" class="btn btn-ghost" data-action="deck-settings" data-panel-toggle="deck" aria-pressed="false" title="Ablauf: Wiedergabe, Dauer, Übergänge"><?= icon('sliders-horizontal') ?><span class="hide-sm">Ablauf</span></button>
        <button type="button" class="btn btn-icon btn-ghost" data-action="fullscreen" title="Vollbild (F)" aria-label="Vollbild"><?= icon('maximize') ?></button>
        <button type="button" class="btn btn-icon btn-ghost" data-action="shortcuts" title="Tastenkürzel (K)" aria-label="Tastenkürzel"><?= icon('keyboard') ?></button>
        <a href="/present/<?= (int) $deckId ?>" class="btn btn-accent ed-present" data-action="present" title="Präsentieren"><?= icon('presentation') ?><span>Präsentieren</span></a>
    </div>
</header>

<div class="ed-main">
    <aside class="ed-screens" aria-label="Screens dieses Ablaufs">
        <div class="ed-screens-list" data-role="screen-list"></div>
        <button type="button" class="btn btn-block ed-add-screen" data-action="add-screen"><?= icon('plus') ?> Screen</button>
    </aside>
    <div class="ed-canvas" data-role="canvas">
        <div data-role="stage" aria-label="Screen-Fläche"></div>
    </div>
    <aside class="ed-panel" data-role="panel" hidden aria-label="Einstellungen"></aside>
</div>

<nav class="ed-dock" data-role="dock" aria-label="Widgets hinzufügen"></nav>
<div class="toasts" aria-live="polite"></div>
</body>
