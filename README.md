# ChalkNorris

Selbst gehostete, DSGVO-konforme Alternative zu Classroomscreen für interaktive Displays, Beamer und iPads.
Keine Verbindungen zu Drittanbietern: Schriften, Icons, Skripte und Sounds liegen auf dem eigenen Server.

## Installation

**Ausführliche Anleitung: [docs/installation.md](docs/installation.md)** – für drei Wege:

- **A) Webspace per SFTP** (Schul-Webspace, Mittwald, all-inkl …): Release-ZIP hochladen, Dokumentenverzeichnis
  auf `public/` setzen, Datenbank anlegen, Web-Installer im Browser.
- **B) Eigener Linux-Server** mit Apache oder nginx (Konfigurationsbeispiele, HTTPS mit certbot, Cronjob).
- **C) Docker**: `compose.production.yml` mit MariaDB und optional Caddy für HTTPS mit automatischem Zertifikat.

Voraussetzungen: PHP 8.2+ mit `pdo_mysql`, `mbstring`, `openssl`, `zip`, `fileinfo` (empfohlen: `gd`, `curl`),
MySQL 8 oder MariaDB 10.6+, HTTPS-Zertifikat. Es werden **keine Composer-Pakete** benötigt.

### Tägliche Bereinigung (Löschfristen)

Läuft **automatisch** einmal pro Tag bei der nächsten Seitenanfrage – auch ohne Cronjob. Zuverlässiger ist eine
der folgenden Varianten (Adresse und Zeile stehen unter Administration → Updates):

- Cronjob: `15 3 * * *  php /pfad/zu/chalknorris/bin/cleanup.php`
- Web-Cron des Hosters: geheime Adresse `https://…/cron/<token>` täglich aufrufen lassen

## Updates

- **Administration → Updates**: „Nach Updates suchen“ installiert das neueste GitHub-Release (mit Sicherung der
  Programmdateien in `storage/backups`) oder ein von Hand hochgeladenes Release-ZIP.
- **Kommandozeile**: `php bin/update.php` – bei einem Git-Checkout `git pull --ff-only` plus Migrationen,
  sonst Download des neuesten Releases. `--check` prüft nur, `--zip=datei.zip` installiert ein Paket.
- `config/config.php`, Uploads und `storage/` bleiben bei jedem Update unangetastet.
  Die **Datenbank** bitte vorher beim Hoster sichern.

## Datenschutz

Vorlagen für Datenschutzerklärung und Impressum stehen unter Administration → Einstellungen.
Für die bzw. den Datenschutzbeauftragten gibt es eine Vorlage für das Verzeichnis von Verarbeitungstätigkeiten:
[docs/verarbeitungsverzeichnis.md](docs/verarbeitungsverzeichnis.md).
Lehrkräfte können unter „Mein Konto“ alle ihre Daten als ZIP herunterladen und ihr Konto löschen.

## Lizenz

ChalkNorris ist freie Software unter der **GNU Affero General Public License 3.0** ([`LICENSE`](LICENSE)),
Copyright © 2026 Harry Nope und Mitwirkende.

- Schulen und Lehrkräfte dürfen ChalkNorris kostenlos installieren, nutzen, weitergeben und verändern.
- Wer eine **veränderte** Fassung anderen zur Nutzung anbietet (auch nur im Browser), muss deren
  Quellcode ebenfalls unter der AGPL zugänglich machen. Für eine unveränderte Installation genügt der
  Verweis auf dieses Repository.
- Es gibt keine Gewährleistung (siehe Abschnitte 15 und 16 der Lizenz).

Mitgelieferte Schriften, Icons, Sticker und Bibliotheken anderer Urheber behalten ihre eigenen freien
Lizenzen: Übersicht in [docs/drittlizenzen.md](docs/drittlizenzen.md).

## Lokale Entwicklung (Docker)

```sh
docker compose up -d --build
docker compose exec app php bin/migrate.php
docker compose exec app php bin/create-admin.php
```

Danach läuft die App unter http://localhost:8090. Mails (Bestätigung, Freischaltung, Passwort vergessen)
werden im Entwicklungsmodus nicht verschickt, sondern in `storage/logs/mail.log` geschrieben.

Haben die Container kein Internet (Docker Desktop mit Proxy), lege eine `.env` an:
`CN_PROXY=http://http.docker.internal:3128`

### Tests

```sh
docker compose exec db mysql -uroot -proot -e "CREATE DATABASE IF NOT EXISTS chalknorris_test; GRANT ALL ON chalknorris_test.* TO 'chalknorris'@'%';"
curl -L -o tools/phpunit.phar https://phar.phpunit.de/phpunit-11.phar   # einmalig, nur für Entwicklung
docker compose exec app php tools/phpunit.phar
node tests/js/todo-engine.test.mjs                 # Zeitlogik der Todo-Liste (Node auf dem Host)
node tests/js/ai-template.test.mjs                 # KI-Vorlage: Beispiele sind gültiges JSON
node tests/js/games.test.mjs                       # Spiele: Wortsuchgitter und Quiz-Raster
docker compose exec app php bin/check-external.php
```

## Neue Version veröffentlichen (Maintainer)

```sh
echo "0.7.0" > VERSION                                   # Versionsnummer erhöhen
docker compose exec app php tools/phpunit.phar           # Tests grün?
docker compose exec app php bin/check-external.php       # alles lokal?
git commit -am "Version 0.7.0" && git push
docker compose exec app php bin/build-release.php /var/www/html/build
gh release create v0.7.0 build/chalknorris-0.7.0.zip --title "ChalkNorris 0.7.0" --notes "…"
```

Installationen finden die neue Version danach unter Administration → Updates → „Nach Updates suchen“.
Der Updater bevorzugt das angehängte `chalknorris-<version>.zip` (ohne Tests, Docker-Dateien usw.).
