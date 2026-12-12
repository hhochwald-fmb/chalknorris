<?php
/** @var int $step @var array $state @var array $errors @var array $old */
$steps = [1 => 'Voraussetzungen', 2 => 'Datenbank', 3 => 'Adresse und Mail', 4 => 'Admin-Konto'];
$v = static fn (string $k, string $d = '') => e($old[$k] ?? $d);
$db = $state['db'] ?? [];
$mail = $state['mail'] ?? [];
?>
<h1>Einrichtung</h1>
<ol class="install-steps">
    <?php foreach ($steps as $n => $label): ?>
    <li class="<?= $n === $step ? 'is-current' : ($n < $step ? 'is-done' : '') ?>">
        <?php if ($n <= (int) $state['reached'] && $n !== $step): ?>
        <a href="/?step=<?= $n ?>"><?= $n ?>. <?= e($label) ?></a>
        <?php else: ?>
        <span><?= $n ?>. <?= e($label) ?></span>
        <?php endif; ?>
    </li>
    <?php endforeach; ?>
</ol>

<?php if (!empty($errors['_'])): ?>
<div class="form-alert" role="alert"><?= e($errors['_']) ?></div>
<?php endif; ?>

<?php if ($step === 1): ?>
<form method="post" class="form">
    <?= csrf_field() ?>
    <input type="hidden" name="action" value="requirements">
    <ul class="install-checks">
        <?php foreach ($requirements as $c): ?>
        <li class="<?= $c['ok'] ? 'is-ok' : ($c['required'] ? 'is-bad' : 'is-warn') ?>">
            <?= icon($c['ok'] ? 'circle-check' : ($c['required'] ? 'circle-x' : 'triangle-alert')) ?>
            <span><?= e($c['label']) ?><?php if (!$c['ok']): ?><br><small><?= e($c['hint']) ?></small><?php endif; ?></span>
        </li>
        <?php endforeach; ?>
    </ul>
    <?php if (!$https): ?>
    <div class="form-alert panel-info"><?= icon('info') ?><span>Die Seite ist nicht über https aufgerufen. Für den Schulbetrieb bitte beim Hoster ein Zertifikat (z. B. Let’s Encrypt) aktivieren – sonst laufen Passwörter unverschlüsselt durchs Netz.</span></div>
    <?php endif; ?>
    <?php if ($requirementsMet): ?>
    <button type="submit" class="btn btn-primary btn-block"><?= icon('arrow-right') ?> Weiter</button>
    <?php else: ?>
    <a class="btn btn-block" href="/"><?= icon('refresh-cw') ?> Erneut prüfen</a>
    <?php endif; ?>
</form>

<?php elseif ($step === 2): ?>
<form method="post" class="form">
    <?= csrf_field() ?>
    <input type="hidden" name="action" value="database">
    <p class="hint">Die Zugangsdaten bekommst du beim Hoster (z. B. im Kundenmenü unter „Datenbanken“). Am besten eine eigene, leere Datenbank für ChalkNorris anlegen.</p>
    <div class="install-row">
        <label class="field">
            <span>Datenbank-Server</span>
            <input type="text" name="db_host" value="<?= $v('db_host', (string) ($db['host'] ?? (getenv('CN_DB_HOST') ?: 'localhost'))) ?>" required>
        </label>
        <label class="field install-port">
            <span>Port</span>
            <input type="number" name="db_port" value="<?= $v('db_port', (string) ($db['port'] ?? 3306)) ?>" min="1" max="65535">
        </label>
    </div>
    <label class="field">
        <span>Name der Datenbank</span>
        <input type="text" name="db_name" value="<?= $v('db_name', (string) ($db['name'] ?? (getenv('CN_DB_NAME') ?: 'chalknorris'))) ?>" required>
    </label>
    <label class="field">
        <span>Benutzer</span>
        <input type="text" name="db_user" value="<?= $v('db_user', (string) ($db['user'] ?? (getenv('CN_DB_USER') ?: ''))) ?>" required autocomplete="off">
    </label>
    <label class="field">
        <span>Passwort</span>
        <input type="password" name="db_password" autocomplete="new-password">
    </label>
    <button type="submit" class="btn btn-primary btn-block"><?= icon('plug') ?> Verbindung prüfen und weiter</button>
</form>

<?php elseif ($step === 3): ?>
<form method="post" class="form">
    <?= csrf_field() ?>
    <input type="hidden" name="action" value="site">
    <label class="field<?= isset($errors['base_url']) ? ' has-error' : '' ?>">
        <span>Adresse von ChalkNorris</span>
        <input type="url" name="base_url" value="<?= $v('base_url', (string) ($state['base_url'] ?? $defaultUrl)) ?>" required>
        <small class="field-error"><?= e($errors['base_url'] ?? '') ?></small>
        <small class="hint">Unter dieser Adresse erreichen Lehrkräfte ChalkNorris. Sie steht auch in Mails und QR-Codes.</small>
    </label>
    <h2 class="install-sub">E-Mail-Versand</h2>
    <p class="hint">Für Bestätigungs-Mails, Freischaltungen und „Passwort vergessen“. Meist das Postfach eines Funktionskontos beim Hoster oder Schulträger.</p>
    <?php $t = $old['mail_transport'] ?? ($mail['transport'] ?? 'smtp'); ?>
    <label class="check"><input type="radio" name="mail_transport" value="smtp"<?= $t !== 'log' ? ' checked' : '' ?>><span>Über einen Mailserver (SMTP) versenden</span></label>
    <label class="check"><input type="radio" name="mail_transport" value="log"<?= $t === 'log' ? ' checked' : '' ?>><span>Später einrichten <small>(Mails landen in storage/logs/mail.log)</small></span></label>
    <?php if (isset($errors['mail'])): ?><div class="form-alert" role="alert"><?= e($errors['mail']) ?></div><?php endif; ?>
    <div class="install-row">
        <label class="field">
            <span>SMTP-Server</span>
            <input type="text" name="mail_host" value="<?= $v('mail_host', (string) ($mail['host'] ?? '')) ?>" placeholder="smtp.meine-schule.de">
        </label>
        <label class="field install-port">
            <span>Port</span>
            <input type="number" name="mail_port" value="<?= $v('mail_port', (string) ($mail['port'] ?? 587)) ?>" min="1" max="65535">
        </label>
    </div>
    <?php $enc = $old['mail_encryption'] ?? ($mail['encryption'] ?? 'tls'); ?>
    <label class="field">
        <span>Verschlüsselung</span>
        <select name="mail_encryption">
            <option value="tls"<?= $enc === 'tls' ? ' selected' : '' ?>>STARTTLS (meist Port 587)</option>
            <option value="ssl"<?= $enc === 'ssl' ? ' selected' : '' ?>>SSL/TLS (meist Port 465)</option>
            <option value=""<?= $enc === '' ? ' selected' : '' ?>>keine (nicht empfohlen)</option>
        </select>
    </label>
    <label class="field">
        <span>SMTP-Benutzer</span>
        <input type="text" name="mail_username" value="<?= $v('mail_username', (string) ($mail['username'] ?? '')) ?>" autocomplete="off">
    </label>
    <label class="field">
        <span>SMTP-Passwort</span>
        <input type="password" name="mail_password" autocomplete="new-password">
    </label>
    <label class="field">
        <span>Absenderadresse</span>
        <input type="email" name="mail_from" value="<?= $v('mail_from', (string) ($mail['from'] ?? '')) ?>" placeholder="tafel@meine-schule.de">
    </label>
    <label class="field">
        <span>Absendername</span>
        <input type="text" name="mail_from_name" value="<?= $v('mail_from_name', (string) ($mail['from_name'] ?? 'ChalkNorris')) ?>">
    </label>
    <button type="submit" class="btn btn-primary btn-block"><?= icon('arrow-right') ?> Weiter</button>
</form>

<?php else: ?>
<form method="post" class="form">
    <?= csrf_field() ?>
    <input type="hidden" name="action" value="admin">
    <p class="hint">Mit diesem Konto schaltest du später Lehrkräfte frei und verwaltest die Einstellungen.</p>
    <?php foreach (['name' => ['Dein Name', 'text', 'name'], 'email' => ['E-Mail', 'email', 'username']] as $k => [$label, $type, $ac]): ?>
    <label class="field<?= isset($errors[$k]) ? ' has-error' : '' ?>">
        <span><?= e($label) ?></span>
        <input type="<?= $type ?>" name="<?= $k ?>" value="<?= $v($k) ?>" autocomplete="<?= $ac ?>" required>
        <small class="field-error"><?= e($errors[$k] ?? '') ?></small>
    </label>
    <?php endforeach; ?>
    <label class="field<?= isset($errors['password']) ? ' has-error' : '' ?>">
        <span>Passwort <small>(mindestens 12 Zeichen)</small></span>
        <input type="password" name="password" autocomplete="new-password" required minlength="12">
        <small class="field-error"><?= e($errors['password'] ?? '') ?></small>
    </label>
    <label class="field<?= isset($errors['password2']) ? ' has-error' : '' ?>">
        <span>Passwort wiederholen</span>
        <input type="password" name="password2" autocomplete="new-password" required minlength="12">
        <small class="field-error"><?= e($errors['password2'] ?? '') ?></small>
    </label>
    <button type="submit" class="btn btn-primary btn-block"><?= icon('rocket') ?> ChalkNorris einrichten</button>
</form>
<?php endif; ?>
