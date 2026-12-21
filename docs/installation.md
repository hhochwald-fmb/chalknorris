# ChalkNorris installieren

Drei Wege – wähle den, der zu deinem Server passt:

| Weg | Für wen | Was du brauchst |
|---|---|---|
| **A) Webspace per SFTP** | Schul-Webspace oder Hosting-Paket (z. B. Mittwald, all-inkl, Strato, IONOS) | Zugang per SFTP/FTP, eine Datenbank, einstellbares Dokumentenverzeichnis |
| **B) Eigener Linux-Server** | vServer oder Schulserver mit SSH (Debian/Ubuntu) | Root-Zugang, Apache oder nginx, PHP, MariaDB/MySQL |
| **C) Docker** | Server, auf dem schon Docker läuft | Docker mit Compose, eine (Sub-)Domain |

Alle drei Wege nutzen denselben Programmstand und dieselben **Online-Updates** (Administration → Updates).

**Voraussetzungen (A und B):** PHP 8.2 oder neuer mit den Erweiterungen `pdo_mysql`, `mbstring`, `openssl`, `zip`,
`fileinfo`, `gd` und `curl` · MySQL 8 oder MariaDB 10.6+ · HTTPS-Zertifikat (z. B. Let's Encrypt).
Composer, Node.js oder ein Build-Schritt sind **nicht** nötig.

---

## A) Webspace per SFTP („oldschool“)

### 1. Paket herunterladen

Auf <https://github.com/hhochwald-fmb/chalknorris/releases> unter „Assets“ die Datei
`chalknorris-<version>.zip` herunterladen (nicht „Source code“) und auf deinem Rechner entpacken.

### 2. Subdomain und Dokumentenverzeichnis

1. Beim Hoster eine (Sub-)Domain anlegen, z. B. `tafel.meine-schule.de`, und HTTPS (Let's Encrypt) aktivieren.
2. Einen Ordner für ChalkNorris anlegen, z. B. `/chalknorris`.
3. **Das Dokumentenverzeichnis (Document Root / „Zielverzeichnis“) der Domain auf den Unterordner `public`
   setzen**, also `/chalknorris/public`.

> **Wichtig:** Ohne diese Einstellung wären `config/` (Zugangsdaten) und `storage/` (Uploads) aus dem Netz
> erreichbar. Kann dein Hoster das nicht, nutze eine Subdomain, bei der es geht, oder frag den Support.

*Mittwald (mStudio):* Domain → „Ziel“ bearbeiten → Verzeichnis `…/chalknorris/public` wählen.
*all-inkl (KAS):* Domain bzw. Subdomain → Bearbeiten → „Pfad“ auf `/chalknorris/public/`.

### 3. PHP-Version

In der Verwaltung des Hosters für diese Domain **PHP 8.2 oder neuer** einstellen. Upload-Grenzen (falls
einstellbar): `upload_max_filesize` 64M, `post_max_size` 70M, `memory_limit` 256M.

### 4. Dateien hochladen

Mit einem SFTP-Programm (z. B. [FileZilla](https://filezilla-project.org/) oder Cyberduck) verbinden – Server,
Benutzer und Passwort stehen in der Hoster-Verwaltung („SFTP-Zugang“ / „SSH-Benutzer“). Dann den **Inhalt**
des entpackten Ordners nach `/chalknorris` hochladen, sodass dort `app/`, `public/`, `config/`, `storage/`,
`bin/` … liegen.

*Tipp:* Das Hochladen vieler kleiner Dateien dauert per FTP ein paar Minuten. Bietet der Hoster einen
Dateimanager mit „Entpacken“, kannst du auch nur die ZIP-Datei hochladen und dort entpacken.

Die Ordner `config/` und `storage/` müssen für PHP **beschreibbar** sein. Bei den meisten Hostern ist das
automatisch so; sonst per FileZilla (Rechtsklick → Dateiberechtigungen) auf `775` setzen.

### 5. Datenbank anlegen

In der Hoster-Verwaltung eine neue, leere **MySQL-/MariaDB-Datenbank** mit eigenem Benutzer anlegen.
Notiere Server (oft `localhost`, bei manchen Hostern ein eigener Name – steht in der Verwaltung bei der
Datenbank), Datenbankname, Benutzer und Passwort.

### 6. Web-Installer

Die Adresse im Browser öffnen (`https://tafel.meine-schule.de`). Der Installer prüft die Voraussetzungen und
fragt nach Datenbank, Adresse, Mailversand und dem ersten Admin-Konto. Danach ist er gesperrt.

> **Gleich nach dem Hochladen einrichten** – bis dahin könnte jede Person, die die Adresse kennt, den Installer
> starten.

### 7. Tägliche Bereinigung

Läuft automatisch einmal am Tag bei der nächsten Seitenanfrage. Zuverlässiger: unter **Administration →
Updates** die geheime **Web-Cron-Adresse** kopieren und beim Hoster als täglichen Cronjob „URL aufrufen“
eintragen (bei Mittwald: Cronjobs → Typ „URL“).

Weiter mit [Nach der Installation](#nach-der-installation).

---

## B) Eigener Linux-Server (Debian/Ubuntu)

### 1. Pakete

```sh
sudo apt update
sudo apt install apache2 mariadb-server php php-mysql php-mbstring php-zip php-gd php-curl php-xml unzip
# nginx statt Apache: nginx php-fpm statt apache2 php
```

Auf älteren Systemen ohne PHP 8.2: z. B. das Repository von Ondřej Surý (`ppa:ondrej/php`) nutzen.

### 2. Programm

```sh
cd /var/www
V=0.25.1   # aktuelle Version, siehe https://github.com/hhochwald-fmb/chalknorris/releases
sudo curl -L -O https://github.com/hhochwald-fmb/chalknorris/releases/download/v$V/chalknorris-$V.zip
sudo unzip chalknorris-$V.zip -d chalknorris
sudo chown -R www-data:www-data /var/www/chalknorris
```

Alternativ per Git (Updates dann mit `git pull`, siehe unten):
`sudo git clone https://github.com/hhochwald-fmb/chalknorris.git /var/www/chalknorris`

### 3. Datenbank

```sh
sudo mysql -e "CREATE DATABASE chalknorris CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
  CREATE USER 'chalknorris'@'localhost' IDENTIFIED BY 'ein-langes-passwort';
  GRANT ALL ON chalknorris.* TO 'chalknorris'@'localhost';"
```

### 4. Webserver

**Apache** (`/etc/apache2/sites-available/chalknorris.conf`):

```apache
<VirtualHost *:80>
    ServerName tafel.meine-schule.de
    DocumentRoot /var/www/chalknorris/public
    <Directory /var/www/chalknorris/public>
        AllowOverride All
        Require all granted
    </Directory>
</VirtualHost>
```

```sh
sudo a2enmod rewrite headers && sudo a2ensite chalknorris && sudo systemctl reload apache2
```

**nginx** (`/etc/nginx/sites-available/chalknorris`):

```nginx
server {
    listen 80;
    server_name tafel.meine-schule.de;
    root /var/www/chalknorris/public;
    index index.php;
    client_max_body_size 70m;

    location / { try_files $uri /index.php?$query_string; }
    location ~ \.php$ {
        include snippets/fastcgi-php.conf;
        fastcgi_pass unix:/run/php/php8.2-fpm.sock;
    }
    location ~ /\. { deny all; }
}
```

### 5. HTTPS

```sh
sudo apt install certbot python3-certbot-apache   # bzw. python3-certbot-nginx
sudo certbot --apache -d tafel.meine-schule.de     # bzw. --nginx
```

### 6. Einrichten

Entweder im Browser (Web-Installer wie bei A, Schritt 6) oder auf der Kommandozeile:

```sh
cd /var/www/chalknorris && sudo -u www-data php bin/setup.php
```

### 7. Cronjob und Logs

```sh
echo '15 3 * * * www-data php /var/www/chalknorris/bin/cleanup.php' | sudo tee /etc/cron.d/chalknorris
```

Datensparsamkeit: Webserver-Zugriffslogs nach höchstens 7 Tagen löschen (logrotate: `rotate 7`, `daily`).

---

## C) Docker

Im Repository liegt alles für den Echtbetrieb: `compose.production.yml` (ChalkNorris + MariaDB, optional Caddy
für HTTPS mit automatischem Zertifikat) und `docker/production/`.

### 1. Herunterladen und konfigurieren

```sh
git clone https://github.com/hhochwald-fmb/chalknorris.git
cd chalknorris
cp .env.production.example .env
nano .env        # Domain und zwei lange Datenbank-Passwörter eintragen
```

Passwörter erzeugen, z. B. mit `openssl rand -base64 24`.

### 2. Starten

**Variante 1 – mit Caddy (HTTPS automatisch):** Die Domain muss auf den Server zeigen, Ports 80 und 443 frei sein.

```sh
docker compose -f compose.production.yml --profile https up -d --build
```

**Variante 2 – hinter einem vorhandenen Reverse-Proxy** (Traefik, nginx Proxy Manager, nginx …):

```sh
docker compose -f compose.production.yml up -d --build
```

ChalkNorris lauscht dann auf `127.0.0.1:8080` (einstellbar mit `CN_HTTP_PORT` in `.env`). Den Proxy auf diese
Adresse zeigen lassen und `X-Forwarded-For` sowie `X-Forwarded-Proto` mitsenden (machen die genannten Proxys
von selbst). Ein Port, der nur an `127.0.0.1` gebunden ist, ist von außen nicht erreichbar – so soll es sein.

### 3. Einrichten

`https://deine-domain` öffnen. Der Installer schlägt Datenbankserver `db` und Benutzer `chalknorris` schon vor;
das Passwort ist `DB_PASSWORD` aus deiner `.env`. Als Adresse die öffentliche `https://…`-Adresse eintragen.

### 4. Betrieb

| Aufgabe | Befehl |
|---|---|
| Status / Logs | `docker compose -f compose.production.yml ps` · `… logs -f app` |
| Tägliche Bereinigung (optional, läuft sonst automatisch) | Host-Cronjob: `15 3 * * * cd /pfad/chalknorris && docker compose -f compose.production.yml exec -T app php bin/cleanup.php` |
| Admin-Konto auf der Kommandozeile | `docker compose -f compose.production.yml exec app php bin/create-admin.php` |
| Datenbank sichern | `docker compose -f compose.production.yml exec -T db sh -c 'mariadb-dump -uroot -p"$MARIADB_ROOT_PASSWORD" chalknorris' > sicherung.sql` |
| Uploads/Konfiguration sichern | `docker run --rm -v chalknorris_app:/data -v "$PWD":/backup alpine tar czf /backup/app.tgz -C /data config storage` |

Das Programm, `config/` und `storage/` liegen im Volume `<ordnername>_app` (beim Klonen wie oben
`chalknorris_app`), die Datenbank in `<ordnername>_db`. Beide bleiben
beim Neustart und bei `docker compose down` erhalten (**nicht** `down -v` verwenden – das löscht die Daten).

### 5. Updates

Wie bei den anderen Wegen über **Administration → Updates** („Nach Updates suchen“). Das Update landet im
Volume und übersteht Neustarts. Ein `git pull` mit neuem Image-Build ist nur nötig, wenn sich die
Docker-Dateien selbst ändern (steht dann in den Release-Notizen).

---

## Nach der Installation

1. Mit dem Admin-Konto anmelden.
2. **Administration → E-Mail:** Mailserver eintragen und „Testmail an mich senden“ – ohne funktionierenden
   Mailversand können sich Lehrkräfte nicht registrieren.
3. **Administration → Einstellungen:** Datenschutzerklärung und Impressum aus den Vorlagen anpassen,
   Speicherkontingent und Registrierung (z. B. nur Adressen der Schuldomain) festlegen.
4. Kolleginnen und Kollegen registrieren sich selbst, bestätigen ihre Mail und werden von dir freigeschaltet.

## Updates und Sicherung

- **Administration → Updates** installiert das neueste Release (mit Sicherung der Programmdateien in
  `storage/backups`). Bei Git-Installationen: `php bin/update.php` (macht `git pull --ff-only` + Migrationen).
- `config/config.php`, Uploads und `storage/` bleiben bei jedem Update unangetastet.
- **Die Datenbank vorher sichern** (Hoster-Verwaltung, `mysqldump` oder den Docker-Befehl oben).

## Wenn etwas nicht klappt

| Problem | Lösung |
|---|---|
| Statt der Startseite erscheint eine Ordnerliste oder `config/` ist erreichbar | Dokumentenverzeichnis zeigt nicht auf `public/` (Schritt A2). |
| „Fehler 500“ direkt nach dem Hochladen | PHP-Version prüfen (mindestens 8.2). Fehlerlog des Hosters ansehen. |
| Installer: „config/ nicht beschreibbar“ | Rechte von `config/` und `storage/` auf 775 bzw. Besitzer `www-data`. |
| Seiten ohne Gestaltung, Links führen ins Leere | `mod_rewrite` fehlt (Apache) oder `try_files` (nginx). Beim Webspace: `.htaccess` in `public/` mit hochgeladen? (versteckte Datei!) |
| Uploads brechen ab | `upload_max_filesize`/`post_max_size` erhöhen (bei nginx zusätzlich `client_max_body_size`). |
| Keine Mails | Administration → E-Mail → „Testmail an mich senden“ zeigt den genauen Fehler. |
| Online-Update: „keine Schreibrechte“ | Programmordner muss dem Webserver-Benutzer gehören (B: `chown -R www-data`). |
