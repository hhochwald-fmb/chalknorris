<div class="message-box">
    <div class="message-icon"><?= icon('monitor') ?></div>
    <h1>Display anmelden</h1>
    <?php if ($code !== null): ?>
    <form method="post" class="form" data-api="/api/auth/pair/approve" data-success="message">
        <input type="hidden" name="token" value="<?= e($token) ?>">
        <div class="form-alert" role="alert" hidden></div>
        <p>Am Display wirst du als <strong><?= e($user['name']) ?></strong> angemeldet.</p>
        <p>Steht am Display dieser Code?</p>
        <p class="pair-code" aria-label="Code <?= e(implode(' ', str_split($code))) ?>"><?= e($code) ?></p>
        <p><small>Nur bestätigen, wenn du den QR-Code gerade selbst am Display geöffnet hast und der Code übereinstimmt.</small></p>
        <label class="check">
            <input type="checkbox" name="remember" value="1">
            <span>Display 30 Tage angemeldet lassen<br><small>Nur, wenn das Gerät nicht von Schülerinnen und Schülern benutzt wird.</small></span>
        </label>
        <button type="submit" class="btn btn-primary btn-block"><?= icon('check') ?> Ja, Display anmelden</button>
    </form>
    <form method="post" class="form" data-api="/api/auth/pair/reject" data-success="message">
        <input type="hidden" name="token" value="<?= e($token) ?>">
        <div class="form-alert" role="alert" hidden></div>
        <button type="submit" class="btn btn-block"><?= icon('x') ?> Nein, Code stimmt nicht</button>
    </form>
    <?php else: ?>
    <p class="notice notice-error"><?= icon('circle-alert') ?> Dieser QR-Code ist abgelaufen oder wurde schon benutzt. Lass am Display einen neuen anzeigen.</p>
    <?php endif; ?>
    <p class="auth-links"><a href="/">Zur Übersicht</a></p>
</div>
