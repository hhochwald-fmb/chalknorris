<h1>Passwort vergessen</h1>
<p class="lead">Gib deine E-Mail-Adresse ein. Wir schicken dir einen Link, mit dem du ein neues Passwort festlegen kannst.</p>
<form method="post" class="form" data-api="/api/auth/forgot" data-success="message" novalidate>
    <div class="form-alert" role="alert" hidden></div>
    <label class="field">
        <span>E-Mail</span>
        <input type="email" name="email" autocomplete="email" required autofocus>
        <small class="field-error" data-for="email"></small>
    </label>
    <button type="submit" class="btn btn-primary btn-block"><?= icon('send') ?> Link anfordern</button>
</form>
<p class="auth-links"><a href="/login">Zurück zur Anmeldung</a></p>
