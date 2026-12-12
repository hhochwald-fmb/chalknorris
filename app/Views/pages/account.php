<section class="page page-narrow">
    <div class="page-head"><h1>Mein Konto</h1></div>

    <div class="card">
        <h2>Deine Daten</h2>
        <dl class="kv">
            <dt>Name</dt><dd><?= e($user['name']) ?></dd>
            <dt>E-Mail</dt><dd><?= e($user['email']) ?></dd>
            <dt>Rolle</dt><dd><?= $user['role'] === 'admin' ? 'Admin' : 'Lehrkraft' ?></dd>
            <dt>Dabei seit</dt><dd><?= e(date('d.m.Y', strtotime($user['created_at']))) ?></dd>
        </dl>
    </div>

    <div class="card">
        <h2>Meine Daten herunterladen</h2>
        <p>Du bekommst eine ZIP-Datei mit allem, was ChalkNorris zu deinem Konto speichert: Konto-Angaben, Ordner und Freigaben, alle Abläufe (auch als .chalk-Dateien zum Wieder-Importieren), Klassenlisten, Abstimmungsergebnisse und deine hochgeladenen Medien.</p>
        <a class="btn" href="/api/account/export" download><?= icon('download') ?> Daten als ZIP herunterladen</a>
    </div>

    <div class="card">
        <h2>Passwort ändern</h2>
        <form method="post" class="form" data-api="/api/account/password" data-success="toast-reset" novalidate>
            <div class="form-alert" role="alert" hidden></div>
            <label class="field">
                <span>Aktuelles Passwort</span>
                <input type="password" name="current" autocomplete="current-password" required>
                <small class="field-error" data-for="current"></small>
            </label>
            <label class="field">
                <span>Neues Passwort <small>(mindestens 12 Zeichen)</small></span>
                <input type="password" name="password" autocomplete="new-password" required minlength="12">
                <small class="field-error" data-for="password"></small>
            </label>
            <button type="submit" class="btn btn-primary"><?= icon('key-round') ?> Passwort ändern</button>
        </form>
    </div>

    <div class="card card-danger">
        <h2>Konto löschen</h2>
        <p>Dein Konto und alle deine Screens, Abläufe, Klassenlisten und Medien werden sofort und endgültig gelöscht.</p>
        <form method="post" class="form" data-api="/api/account/delete" data-confirm="Willst du dein Konto wirklich endgültig löschen? Das lässt sich nicht rückgängig machen." novalidate>
            <div class="form-alert" role="alert" hidden></div>
            <label class="field">
                <span>Zur Bestätigung dein Passwort</span>
                <input type="password" name="current" autocomplete="current-password" required>
                <small class="field-error" data-for="current"></small>
            </label>
            <button type="submit" class="btn btn-danger"><?= icon('trash-2') ?> Konto endgültig löschen</button>
        </form>
    </div>
</section>
