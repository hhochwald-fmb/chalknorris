<div class="library" data-role="library" data-admin="<?= \ChalkNorris\Services\Auth::isAdmin() ? '1' : '0' ?>" data-user="<?= (int) \ChalkNorris\Services\Auth::id() ?>">
    <aside class="lib-side" aria-label="Ordner und Ansichten">
        <button type="button" class="btn btn-primary btn-block" data-action="new-deck"><?= icon('plus') ?> Neuer Ablauf</button>
        <div class="lib-actions">
            <button type="button" class="btn" data-action="import" title="Ablauf aus .chalk- oder .json-Datei importieren"><?= icon('file-up') ?> Importieren</button>
            <button type="button" class="btn" data-action="ai" title="Ablauf mit einer KI aus deinem Stundenentwurf erstellen"><?= icon('wand-sparkles') ?> Mit KI</button>
        </div>
        <nav class="lib-nav">
            <button type="button" class="lib-link" data-view="all"><?= icon('layout-grid') ?><span>Alle Abläufe</span></button>
            <button type="button" class="lib-link" data-view="recent"><?= icon('history') ?><span>Zuletzt benutzt</span></button>
            <button type="button" class="lib-link lib-drop" data-view="folder" data-folder=""><?= icon('inbox') ?><span>Ohne Ordner</span></button>
            <button type="button" class="lib-link" data-view="templates"><?= icon('sparkles') ?><span>Vorlagen</span></button>
        </nav>
        <div class="lib-section">
            <span>Ordner</span>
            <button type="button" class="btn btn-icon btn-ghost btn-sm" data-action="new-folder" title="Neuer Ordner" aria-label="Neuer Ordner"><?= icon('folder-plus') ?></button>
        </div>
        <div class="lib-tree" data-role="tree"></div>
        <nav class="lib-nav lib-nav-bottom">
            <button type="button" class="lib-link" data-view="media"><?= icon('images') ?><span>Meine Medien</span></button>
            <button type="button" class="lib-link" data-action="class-lists"><?= icon('users') ?><span>Klassenlisten</span></button>
            <button type="button" class="lib-link" data-view="trash"><?= icon('trash-2') ?><span>Papierkorb</span></button>
        </nav>
    </aside>

    <section class="lib-main">
        <div class="lib-head">
            <div class="lib-title">
                <nav class="breadcrumb" data-role="breadcrumb" aria-label="Pfad"></nav>
                <h1 data-role="view-title">Alle Abläufe</h1>
            </div>
            <div class="lib-tools">
                <label class="search">
                    <?= icon('search') ?>
                    <input type="search" data-role="search" placeholder="Titel und Inhalte durchsuchen" aria-label="Suchen">
                </label>
                <label class="select-inline">
                    <span class="sr-only">Sortierung</span>
                    <select data-role="sort">
                        <option value="updated">Zuletzt geändert</option>
                        <option value="used">Zuletzt benutzt</option>
                        <option value="created">Erstellt</option>
                        <option value="name">Name</option>
                    </select>
                </label>
            </div>
        </div>
        <div class="tag-filter" data-role="tags"></div>
        <div data-role="content" aria-live="polite"></div>
    </section>
</div>
