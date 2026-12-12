<h1>Neues Passwort</h1>
<?php if ($valid): ?>
<form method="post" class="form" data-api="/api/auth/reset" data-success="message" novalidate>
    <input type="hidden" name="token" value="<?= e($token) ?>">
    <div class="form-alert" role="alert" hidden></div>
    <label class="field">
        <span>Neues Passwort <small>(mindestens 12 Zeichen)</small></span>
        <input type="password" name="password" autocomplete="new-password" required minlength="12" autofocus>
        <small class="field-error" data-for="password"></small>
    </label>
    <button type="submit" class="btn btn-primary btn-block"><?= icon('key-round') ?> Passwort speichern</button>
</form>
<?php else: ?>
<p class="notice notice-error"><?= icon('circle-alert') ?> Dieser Link ist ungültig oder abgelaufen.</p>
<p class="auth-links"><a href="/forgot">Neuen Link anfordern</a></p>
<?php endif; ?>
