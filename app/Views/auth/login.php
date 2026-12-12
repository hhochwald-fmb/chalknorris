<h1>Anmelden</h1>
<form method="post" class="form" data-api="/api/auth/login" novalidate>
    <input type="hidden" name="next" value="<?= e($next) ?>">
    <div class="form-alert" role="alert" hidden></div>
    <label class="field">
        <span>E-Mail</span>
        <input type="email" name="email" autocomplete="username" required autofocus>
        <small class="field-error" data-for="email"></small>
    </label>
    <label class="field">
        <span>Passwort</span>
        <input type="password" name="password" autocomplete="current-password" required>
        <small class="field-error" data-for="password"></small>
    </label>
    <label class="check">
        <input type="checkbox" name="remember" value="1">
        <span>Auf diesem Gerät angemeldet bleiben (30 Tage)<br><small>Nur auf deinem eigenen Gerät, nicht am Display im Klassenzimmer.</small></span>
    </label>
    <button type="submit" class="btn btn-primary btn-block"><?= icon('log-in') ?> Anmelden</button>
</form>
<p class="auth-links">
    <a href="/forgot">Passwort vergessen?</a>
    <?php if ($registrationEnabled): ?>
    <span>·</span> <a href="/register">Neu hier? Registrieren</a>
    <?php endif; ?>
</p>
