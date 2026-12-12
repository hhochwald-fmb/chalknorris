<h1>Registrieren</h1>
<?php if (!$enabled): ?>
<p class="notice"><?= icon('info') ?> Die Registrierung ist derzeit geschlossen. Wende dich bitte an die Administration deiner Schule.</p>
<p class="auth-links"><a href="/login">Zur Anmeldung</a></p>
<?php else: ?>
<p class="lead">Nach der Registrierung bestätigst du deine Adresse per Mail. Danach schaltet die Administration dein Konto frei.</p>
<form method="post" class="form" data-api="/api/auth/register" novalidate>
    <div class="form-alert" role="alert" hidden></div>
    <label class="field">
        <span>Name</span>
        <input type="text" name="name" autocomplete="name" required maxlength="120" autofocus>
        <small class="field-error" data-for="name"></small>
    </label>
    <label class="field">
        <span>Dienstliche E-Mail</span>
        <input type="email" name="email" autocomplete="email" required maxlength="190"
            <?php if ($domains): ?>placeholder="name@<?= e($domains[0]) ?>"<?php endif; ?>>
        <?php if ($domains): ?><small class="hint">Erlaubt: <?= e(implode(', ', array_map(fn ($d) => '@' . $d, $domains))) ?></small><?php endif; ?>
        <small class="field-error" data-for="email"></small>
    </label>
    <label class="field">
        <span>Passwort <small>(mindestens 12 Zeichen)</small></span>
        <input type="password" name="password" autocomplete="new-password" required minlength="12">
        <small class="field-error" data-for="password"></small>
    </label>
    <label class="check">
        <input type="checkbox" name="privacy" value="1" required>
        <span>Ich habe die <a href="/datenschutz" target="_blank">Datenschutzerklärung</a> gelesen und stimme ihr zu.</span>
    </label>
    <small class="field-error" data-for="privacy"></small>
    <button type="submit" class="btn btn-primary btn-block"><?= icon('user-plus') ?> Konto anfragen</button>
</form>
<p class="auth-links"><a href="/login">Ich habe schon ein Konto</a></p>
<?php endif; ?>
