# ChalkNorris

Selbst gehostete, DSGVO-konforme Classroomscreen-Alternative für interaktive Displays (i3), Beamer und iPads.
Vollständige Spezifikation: `ChalkNorris – Spezifikation.md` (maßgeblich bei Fragen).

## Kurzfassung

- Lehrkräfte bauen **Screens** (16:9, Widgets mit Prozent-Positionen) und ordnen sie in **Abläufen** (Decks) und **Ordnern**.
- **Todo-Liste** mit Unterrichtsschritten und Zeitvorgaben läuft automatisch ab und kann Screens wechseln (`PlaybackController`).
- **Abstimmungen** am Display und per QR-Code/Join-Code (`/v/{code}`), anonym, Polling alle 2 s.
- Selbstregistrierung → Mail-Bestätigung → **Freischaltung durch Admin** → Login.
- Oberfläche Deutsch; Schülertexte in Du-Form. Code-Bezeichner Englisch, Kommentare Deutsch.

## Stack

- PHP 8.2+, MySQL 8 / MariaDB 10.6+, PDO. **Keine Composer-Abhängigkeiten zur Laufzeit** (eigener Autoloader in `app/bootstrap.php`, eigener SMTP-Mailer).
- Frontend: Vanilla JS (ES-Module), eigenes CSS, kein Build-Schritt.
- Eigener Router: `public/index.php` → `app/routes.php`.
- Lokal: `docker compose up -d` → http://localhost:8090 (Mails landen in `storage/logs/mail.log`).
  Falls Container kein Internet haben: `.env` mit `CN_PROXY=http://http.docker.internal:3128`.

## Kernregeln (immer einhalten)

1. **Keine externen Ressourcen.** Keine CDNs, Google Fonts, Analytics, fremde Widgets. Alles liegt in `public/assets/`.
   Vor jedem Commit: `docker compose exec app php bin/check-external.php` muss grün sein.
2. **Nur Prepared Statements** (`Database::run()` & Co.), nie Werte in SQL-Strings einbauen.
3. **CSRF-Token** für alle zustandsändernden Requests (Header `X-CSRF-Token` oder Feld `_csrf`). Der Router prüft das zentral.
4. Ausgabe escapen: `e()` in PHP-Views, `textContent` im JS. Keine Inline-Skripte/-Styles (CSP!).
5. Rechteprüfung in jedem Controller (eigene/geteilte Objekte, Admin nur `role = admin`).
6. Keine IP-Adressen in der Datenbank (Drosselung nutzt HMAC-Hashes mit kurzer Lebensdauer).
7. Bei Unklarheiten die einfachere, datensparsamere Lösung wählen und mit `// TODO(Entscheidung):` markieren.

## Befehle

```sh
docker compose exec app php bin/migrate.php          # Migrationen ausführen
docker compose exec app php bin/create-admin.php     # ersten Admin anlegen
docker compose exec app php bin/check-external.php   # Prüfung „alles lokal“
docker compose exec app php bin/cleanup.php          # Löschfristen (Cronjob, täglich)
docker compose exec app php tools/phpunit.phar       # Tests (tools/phpunit.phar siehe README)
```

## Phasen

1 Grundgerüst · 2 Konten · 3 Screens & Editor · 4 Todo-Liste & Abläufe · 5 Abstimmungen · 6 Rest & Feinschliff.
Nach jeder Phase: lauffähiger Stand, Tests, Commit.
