<h1>Fertig eingerichtet</h1>
<div class="form-alert is-ok" role="status">ChalkNorris ist eingerichtet. Der Installer ist ab jetzt gesperrt.</div>

<h2 class="install-sub">Tägliche Bereinigung (Löschfristen)</h2>
<p>Läuft <strong>automatisch</strong> einmal am Tag, wenn jemand ChalkNorris benutzt. Du musst nichts tun.
Zuverlässiger ist ein Cronjob – falls dein Hoster einen anbietet, nimm <em>eine</em> dieser Varianten:</p>
<label class="field">
    <span>Web-Cron (Cron-Menü des Hosters, „URL aufrufen“, täglich)</span>
    <input type="text" value="<?= e($cronUrl) ?>" readonly>
    <small class="hint">Geheim halten. Steht auch später unter Administration → Updates.</small>
</label>
<label class="field">
    <span>Cronjob mit Kommandozeile (eigener Server, crontab -e)</span>
    <input type="text" value="<?= e($cronLine) ?>" readonly>
</label>

<?php if (!$https): ?>
<div class="form-alert panel-info"><?= icon('info') ?><span>Die Adresse beginnt nicht mit https. Bitte ein Zertifikat aktivieren und die Adresse danach in <code>config/config.php</code> anpassen (<code>base_url</code> und <code>cookie_secure</code> auf true).</span></div>
<?php endif; ?>

<p class="hint">Nächste Schritte: anmelden, unter Administration → Einstellungen Datenschutzerklärung und Impressum eintragen, dann die Kolleginnen und Kollegen einladen.</p>
<a class="btn btn-primary btn-block" href="/login"><?= icon('log-in') ?> Zur Anmeldung</a>
