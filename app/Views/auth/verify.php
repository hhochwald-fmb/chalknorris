<div class="message-box">
    <div class="message-icon"><?= icon('mail') ?></div>
    <h1>E-Mail bestätigen</h1>
    <?php if ($valid): ?>
    <form method="post" class="form" data-api="/api/auth/verify" data-success="message">
        <input type="hidden" name="token" value="<?= e($token) ?>">
        <div class="form-alert" role="alert" hidden></div>
        <p>Klicke auf den Button, um deine E-Mail-Adresse zu bestätigen.</p>
        <button type="submit" class="btn btn-primary btn-block"><?= icon('check') ?> Adresse bestätigen</button>
    </form>
    <?php else: ?>
    <p class="notice notice-error"><?= icon('circle-alert') ?> Dieser Link ist ungültig, schon benutzt oder abgelaufen.</p>
    <?php endif; ?>
    <p class="auth-links"><a href="/login">Zur Anmeldung</a></p>
</div>
