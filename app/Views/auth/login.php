<h1>Anmelden</h1>
<div class="pair-box" data-role="pair" data-next="<?= e($next) ?>" hidden></div>
<form method="post" class="form" data-api="/api/auth/login" data-role="login-form" novalidate>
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
        <span>Auf diesem Gerät angemeldet bleiben (30 Tage)<br><small>Nur auf deinem eigenen Gerät, nicht am Display im Klassenzimmer. Ohne Haken endet die Anmeldung 8 Stunden nach der letzten Nutzung – melde dich an gemeinsam genutzten Geräten immer ab.</small></span>
    </label>
    <button type="submit" class="btn btn-primary btn-block"><?= icon('log-in') ?> Anmelden</button>
</form>
<div class="pair-start" data-role="pair-start">
    <div class="pair-or"><span>oder</span></div>
    <button type="button" class="btn btn-block" data-action="pair"><?= icon('smartphone') ?> Mit dem Handy anmelden</button>
    <small>Für das Display im Klassenzimmer: QR-Code scannen, am Handy bestätigen – niemand sieht dein Passwort.</small>
</div>
<p class="auth-links">
    <a href="/forgot">Passwort vergessen?</a>
    <?php if ($registrationEnabled): ?>
    <span>·</span> <a href="/register">Neu hier? Registrieren</a>
    <?php endif; ?>
</p>
