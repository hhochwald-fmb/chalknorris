<section class="page">
    <div class="page-head">
        <div>
            <h1>Administration</h1>
            <p class="lead">Konten freischalten, Einstellungen pflegen, Protokoll einsehen.</p>
        </div>
    </div>

    <div class="tabs" role="tablist" aria-label="Bereiche">
        <button class="tab" role="tab" data-tab="users" data-filter="pending" aria-selected="true">
            <?= icon('user-check') ?> Offene Anfragen <span class="badge" data-count="pending"><?= (int) $pending ?></span>
        </button>
        <button class="tab" role="tab" data-tab="users" data-filter="all" aria-selected="false"><?= icon('users') ?> Alle Konten</button>
        <button class="tab" role="tab" data-tab="settings" aria-selected="false"><?= icon('settings') ?> Einstellungen</button>
        <button class="tab" role="tab" data-tab="mail" aria-selected="false"><?= icon('mail') ?> E-Mail</button>
        <button class="tab" role="tab" data-tab="audit" aria-selected="false"><?= icon('scroll-text') ?> Protokoll</button>
        <button class="tab" role="tab" data-tab="updates" aria-selected="false"><?= icon('cloud-download') ?> Updates</button>
    </div>

    <div class="tab-panel" data-panel="users">
        <div class="toolbar">
            <div class="segmented" data-role="status-filter" hidden>
                <button data-filter="all" aria-pressed="true">Alle</button>
                <button data-filter="active" aria-pressed="false">Aktiv</button>
                <button data-filter="pending" aria-pressed="false">Offen</button>
                <button data-filter="disabled" aria-pressed="false">Gesperrt</button>
                <button data-filter="rejected" aria-pressed="false">Abgelehnt</button>
            </div>
            <label class="search">
                <?= icon('search') ?>
                <input type="search" placeholder="Name oder E-Mail suchen" data-role="user-search" aria-label="Konten durchsuchen">
            </label>
            <button class="btn" data-action="new-user"><?= icon('user-plus') ?> Konto anlegen</button>
        </div>
        <div class="user-list" data-role="user-list" aria-live="polite"></div>
    </div>

    <div class="tab-panel" data-panel="settings" hidden>
        <form method="post" class="form settings-form" data-role="settings-form" novalidate>
            <div class="card">
                <h2>Registrierung</h2>
                <label class="switch">
                    <input type="checkbox" name="registration_enabled">
                    <span>Selbstregistrierung erlauben</span>
                </label>
                <label class="field">
                    <span>Erlaubte Mail-Domains</span>
                    <input type="text" name="allowed_email_domains" placeholder="z. B. schickhardt-gymnasium.de">
                    <small class="hint">Mehrere durch Komma trennen. Leer = alle Domains erlaubt.</small>
                </label>
            </div>
            <div class="card">
                <h2>Speicher</h2>
                <div class="field-row">
                    <label class="field">
                        <span>Standard-Kontingent pro Lehrkraft (MB)</span>
                        <input type="number" name="default_quota_mb" min="1" step="1">
                    </label>
                    <label class="field">
                        <span>Maximale Dateigröße pro Upload (MB)</span>
                        <input type="number" name="max_upload_mb" min="1" step="1">
                    </label>
                </div>
            </div>
            <div class="card">
                <h2>Einbettungen und Wortfilter</h2>
                <label class="field">
                    <span>Whitelist für das Widget „Einbetten“</span>
                    <textarea name="embed_whitelist" rows="3" placeholder="eine Domain pro Zeile, z. B. phet.colorado.edu"></textarea>
                    <small class="hint">Standardmäßig leer = Einbetten ist aus. Eingetragene Domains werden in die Content-Security-Policy übernommen.</small>
                </label>
                <label class="switch">
                    <input type="checkbox" name="html_external">
                    <span>HTML-Dateien dürfen Bibliotheken aus dem Internet nachladen (z. B. React, Tailwind, Chart.js aus einem CDN)</span>
                </label>
                <small class="hint">Für das Widget „HTML-Datei“ (z. B. heruntergeladene Claude-Artefakte). Aus: nur Dateien, die alles selbst enthalten, funktionieren.
                    An: die Tafel lädt beim Anzeigen Dateien von diesen Servern (die erfahren IP-Adresse und Gerät der Tafel). Die HTML-Datei bleibt in jedem Fall abgeschottet und kann keine Daten von ChalkNorris lesen oder senden.</small>
                <label class="field">
                    <span>Wortfilter für Freitext-Abstimmungen</span>
                    <textarea name="word_filter" rows="3" placeholder="ein Wort pro Zeile"></textarea>
                </label>
            </div>
            <div class="card">
                <h2>Videos per Link</h2>
                <p class="hint">Lehrkräfte können im Video-Widget statt einer hochgeladenen Datei auch einen Link angeben. Von den Portalen wird erst etwas geladen, wenn die Lehrkraft am Display auf „Abspielen“ tippt; vorher sieht man nur einen Platzhalter.</p>
                <label class="switch">
                    <input type="checkbox" name="video_youtube">
                    <span>YouTube erlauben (über youtube-nocookie.com)</span>
                </label>
                <label class="switch">
                    <input type="checkbox" name="video_vimeo">
                    <span>Vimeo erlauben (mit „Do Not Track“)</span>
                </label>
                <label class="switch">
                    <input type="checkbox" name="video_any_https">
                    <span>Direktlinks von allen https-Servern erlauben (z. B. Clouds von Kolleginnen und Kollegen)</span>
                </label>
                <label class="field">
                    <span>Feste Videoserver für Direktlinks (MP4/WebM)</span>
                    <textarea name="video_hosts" rows="2" placeholder="eine Domain pro Zeile, z. B. clipo.meine-schule.de"></textarea>
                    <small class="hint">Z. B. der Direktlink aus Clipo („…/uploads/…mp4“) oder ein Nextcloud-Freigabelink (ohne Passwort). Nur https. Das Video spielt im eigenen Player von ChalkNorris. Nur nötig, wenn „alle https-Server“ aus ist; Videos von hier eingetragenen Servern zeigen schon vor dem Abspielen Vorschaubild und Länge.</small>
                </label>
                <p class="form-alert panel-info"><?= icon('shield-alert') ?><span>Beim Abspielen von YouTube oder Vimeo baut das Gerät an der Tafel eine Verbindung zum Anbieter auf (IP-Adresse der Schule, Geräteinformationen). Schülergeräte sind nicht beteiligt. Klärt die Freigabe mit eurer bzw. eurem Datenschutzbeauftragten und nehmt sie ins Verarbeitungsverzeichnis auf.</span></p>
            </div>
            <div class="card">
                <h2>Datenschutz und Impressum</h2>
                <p class="hint">Mit „Vorlage einfügen“ den Mustertext übernehmen und alle Stellen in [eckigen Klammern] ersetzen.
                    Überschriften beginnen mit „## “, Absätze werden durch eine Leerzeile getrennt. Bitte mit der Schulleitung bzw. dem/der Datenschutzbeauftragten abstimmen.</p>
                <?php foreach (['privacy_text' => ['Datenschutzerklärung', 'privacy_template', 14], 'imprint_text' => ['Impressum', 'imprint_template', 8]] as $key => [$label, $tpl, $rows]): ?>
                <div class="field">
                    <span class="legal-head"><label for="set-<?= $key ?>"><?= e($label) ?></label>
                        <button type="button" class="btn btn-sm" data-action="insert-template" data-target="<?= $key ?>"
                            data-template="<?= e((string) file_get_contents(CN_ROOT . '/app/Views/pages/' . $tpl . '.txt')) ?>"><?= icon('file-text') ?> Vorlage einfügen</button></span>
                    <textarea id="set-<?= $key ?>" name="<?= $key ?>" rows="<?= $rows ?>" placeholder="Leer = die Vorlage wird angezeigt."></textarea>
                </div>
                <?php endforeach; ?>
            </div>
            <div class="sticky-actions">
                <button type="submit" class="btn btn-primary"><?= icon('save') ?> Einstellungen speichern</button>
            </div>
        </form>
    </div>

    <div class="tab-panel" data-panel="updates" hidden>
        <div class="update-grid">
            <div class="update-col">
                <div class="card">
                    <h2>Installierte Version</h2>
                    <p class="update-version"><strong data-role="cur-version">–</strong> <span class="hint" data-role="env"></span></p>
                    <div data-role="update-warnings"></div>
                    <div class="update-actions">
                        <button type="button" class="btn btn-primary" data-action="check-update"><?= icon('refresh-cw') ?> Nach Updates suchen</button>
                    </div>
                    <div data-role="update-result" aria-live="polite"></div>
                </div>
                <div class="card">
                    <h2>Datensicherungen</h2>
                    <p class="hint">Liegen auf dem Server in <code>storage/backups</code> (zum Zurückspielen per FTP entpacken). Die Datenbank sichert ein Update nicht – bitte regelmäßig beim Hoster sichern.</p>
                    <ul class="backup-list" data-role="backups"></ul>
                </div>
            </div>
            <div class="update-col">
                <div class="card">
                    <h2>Update-Quelle</h2>
                    <label class="field">
                        <span>GitHub-Repository</span>
                        <input type="text" data-role="update-repo" placeholder="konto/projekt" maxlength="120" autocomplete="off" spellcheck="false">
                        <small class="hint">Gesucht wird das neueste veröffentlichte Release. Vor jedem Update werden die Programmdateien in <code>storage/backups</code> gesichert; <code>config/config.php</code>, Uploads und <code>storage/</code> bleiben unangetastet.</small>
                    </label>
                    <button type="button" class="btn" data-action="save-repo"><?= icon('save') ?> Speichern</button>
                    <h2 class="update-sub">Paket von Hand installieren</h2>
                    <p class="hint">Falls der Server GitHub nicht erreicht: ZIP des Releases herunterladen und hier hochladen.</p>
                    <input type="file" accept=".zip,application/zip" data-role="update-file" hidden>
                    <button type="button" class="btn" data-action="upload-update"><?= icon('file-up') ?> ZIP hochladen und installieren</button>
                </div>
                <div class="card">
                    <h2>Tägliche Bereinigung</h2>
                    <p class="hint">Löscht Daten nach den Fristen (abgelaufene Stimmen, Papierkorb, unbestätigte Konten …).
                        Läuft automatisch einmal am Tag bei der nächsten Seitenanfrage; zuverlässiger mit einem Cronjob.</p>
                    <p>Letzter Lauf: <strong><?= $cleanupLast ? e(date('d.m.Y, H:i', $cleanupLast)) . ' Uhr' : 'noch nie' ?></strong></p>
                    <label class="field">
                        <span>Web-Cron-Adresse (täglich im Cron-Menü des Hosters aufrufen)</span>
                        <span class="copy-row"><input type="text" value="<?= e($cronUrl) ?>" readonly class="mono"><button type="button" class="btn btn-icon" data-action="copy" title="Kopieren" aria-label="Web-Cron-Adresse kopieren"><?= icon('copy') ?></button></span>
                        <small class="hint">Geheim halten – wer sie kennt, kann nur die Bereinigung anstoßen (höchstens einmal pro Stunde).</small>
                    </label>
                    <label class="field">
                        <span>Oder als Cronjob (eigener Server)</span>
                        <span class="copy-row"><input type="text" value="<?= e($cronLine) ?>" readonly class="mono"><button type="button" class="btn btn-icon" data-action="copy" title="Kopieren" aria-label="Cronjob-Zeile kopieren"><?= icon('copy') ?></button></span>
                    </label>
                </div>
            </div>
        </div>
    </div>

    <div class="tab-panel" data-panel="mail" hidden>
        <form class="form mail-form card" data-role="mail-form" novalidate autocomplete="off">
            <div class="mail-head">
                <h2>E-Mail-Versand</h2>
                <span class="pill" data-role="mail-source"></span>
            </div>
            <p class="hint">ChalkNorris verschickt Mails zur Bestätigung der Adresse, bei Freischaltung, Ablehnung und zum Zurücksetzen des Passworts.
                Trage hier die Zugangsdaten eines Postfachs ein (z. B. bei Mittwald: Server <code>mail.agenturserver.de</code>, Port 465 mit SSL oder 587 mit TLS, Benutzername = die volle Mailadresse).</p>
            <div class="form-alert" role="alert" hidden></div>

            <div class="field">
                <span>Versand</span>
                <div class="segmented" data-role="mail-transport">
                    <button type="button" data-value="smtp" aria-pressed="true">Über SMTP-Server</button>
                    <button type="button" data-value="log" aria-pressed="false">Nur protokollieren (Test)</button>
                </div>
                <input type="hidden" name="transport" value="smtp">
                <small class="hint" data-role="mail-log-hint" hidden>Es wird nichts verschickt; Mails landen in <code>storage/logs/mail.log</code>. Nur für Tests – Registrierungen funktionieren so nicht.</small>
            </div>
            <div class="mail-smtp" data-role="mail-smtp">
                <div class="field-row mail-row">
                    <label class="field mail-host"><span>SMTP-Server</span><input type="text" name="host" placeholder="smtp.example.de" spellcheck="false" maxlength="253"><small class="field-error" data-for="host"></small></label>
                    <label class="field mail-port"><span>Port</span><input type="number" name="port" min="1" max="65535" placeholder="587"><small class="field-error" data-for="port"></small></label>
                    <label class="field mail-enc"><span>Verschlüsselung</span>
                        <select name="encryption"><option value="tls">STARTTLS (meist Port 587)</option><option value="ssl">SSL/TLS (meist Port 465)</option><option value="">keine (nicht empfohlen)</option></select>
                    </label>
                </div>
                <div class="field-row">
                    <label class="field"><span>Benutzername</span><input type="text" name="username" autocomplete="off" spellcheck="false" maxlength="200"></label>
                    <label class="field"><span>Passwort</span><input type="password" name="password" autocomplete="new-password" maxlength="500" data-role="mail-password">
                        <small class="hint" data-role="mail-pw-hint"></small></label>
                </div>
                <div class="field-row">
                    <label class="field"><span>Absenderadresse</span><input type="email" name="from" placeholder="chalknorris@schule.de" maxlength="190"><small class="field-error" data-for="from"></small></label>
                    <label class="field"><span>Absendername</span><input type="text" name="from_name" placeholder="ChalkNorris" maxlength="100"></label>
                </div>
            </div>
            <div class="mail-actions">
                <button type="button" class="btn" data-action="mail-test"><?= icon('send') ?> Testmail an mich senden</button>
                <button type="submit" class="btn btn-primary"><?= icon('save') ?> Speichern</button>
                <button type="button" class="btn btn-ghost mail-reset" data-action="mail-use-config" hidden><?= icon('rotate-ccw') ?> Wieder config.php verwenden</button>
            </div>
            <p class="hint mail-foot">Das Passwort wird verschlüsselt gespeichert und nie wieder angezeigt. Die Testmail geht an deine eigene Adresse und nutzt die Werte im Formular – auch bevor du speicherst.</p>
        </form>
    </div>

    <div class="tab-panel" data-panel="audit" hidden>
        <div class="card card-flush">
            <table class="table" data-role="audit-table">
                <thead><tr><th>Zeitpunkt</th><th>Wer</th><th>Aktion</th><th>Details</th></tr></thead>
                <tbody></tbody>
            </table>
        </div>
    </div>
</section>

<dialog class="dialog" data-role="reject-dialog">
    <form method="dialog" class="form">
        <h2>Anfrage ablehnen</h2>
        <p data-role="reject-who"></p>
        <label class="field">
            <span>Begründung (optional, wird per Mail mitgeschickt)</span>
            <textarea name="reason" rows="3" maxlength="500"></textarea>
        </label>
        <div class="dialog-actions">
            <button type="button" class="btn" data-close>Abbrechen</button>
            <button value="ok" class="btn btn-danger">Ablehnen</button>
        </div>
    </form>
</dialog>

<dialog class="dialog" data-role="user-dialog">
    <form method="dialog" class="form" novalidate>
        <h2>Konto anlegen</h2>
        <p class="hint">Das Konto ist sofort aktiv. Teile das Passwort der Person auf sicherem Weg mit.</p>
        <div class="form-alert" role="alert" hidden></div>
        <label class="field"><span>Name</span><input type="text" name="name" maxlength="120"><small class="field-error" data-for="name"></small></label>
        <label class="field"><span>E-Mail</span><input type="email" name="email" maxlength="190"><small class="field-error" data-for="email"></small></label>
        <label class="field"><span>Start-Passwort (mind. 12 Zeichen)</span><input type="text" name="password" autocomplete="off"><small class="field-error" data-for="password"></small></label>
        <label class="field"><span>Rolle</span>
            <select name="role"><option value="teacher">Lehrkraft</option><option value="admin">Admin</option></select>
        </label>
        <div class="dialog-actions">
            <button type="button" class="btn" data-close>Abbrechen</button>
            <button value="ok" class="btn btn-primary">Anlegen</button>
        </div>
    </form>
</dialog>
