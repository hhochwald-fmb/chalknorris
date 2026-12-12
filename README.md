# ChalkNorris

Selbst gehostete, DSGVO-konforme Alternative zu Classroomscreen für interaktive Displays, Beamer und iPads.
Keine Verbindungen zu Drittanbietern: Schriften, Icons, Skripte und Sounds liegen auf dem eigenen Server.

## Installation

Voraussetzungen: PHP 8.2+ mit `pdo_mysql`, `mbstring`, `openssl`, `zip`, `fileinfo` (empfohlen: `gd`, `curl`),
MySQL 8 oder MariaDB 10.6+, HTTPS-Zertifikat. Es werden **keine Composer-Pakete** benötigt.

### A) Webspace ohne SSH (Web-Installer)

1. Release-Paket `chalknorris-<version>.zip` herunterladen, entpacken und per FTP hochladen.
2. Beim Hoster den **Dokumentenstamm (Document Root) auf den Ordner `public/`** setzen.
   Ohne diese Einstellung wären `config/` und `storage/` aus dem Netz erreichbar.
3. Eine leere MySQL-/MariaDB-Datenbank anlegen.
4. Die Adresse im Browser aufrufen – der Installer führt durch Voraussetzungen, Datenbank,
   Adresse/Mail und Admin-Konto und schreibt `config/config.php`. Danach ist er gesperrt.
   **Direkt nach dem Hochladen einrichten**: bis dahin könnte jede Person mit der Adresse den Installer starten.

### B) Eigener Server mit SSH

```sh
git clone https://github.com/hhochwald-fmb/chalknorris.git /var/www/chalknorris   # oder Release-ZIP entpacken
cd /var/www/chalknorris
php bin/setup.php            # fragt dieselben Angaben ab wie der Web-Installer
chown -R www-data: storage config
```

Webserver: Document Root auf `public/`, HTTPS erzwingen (Apache: `.htaccess` liegt bei; nginx: alle Anfragen,
die keine Datei sind, an `public/index.php`). Webserver-Logs nach 7 Tagen löschen (Datensparsamkeit).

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
Lehrkräfte können unter „Mein Konto“ alle ihre Daten als ZIP herunterladen und ihr Konto löschen.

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
