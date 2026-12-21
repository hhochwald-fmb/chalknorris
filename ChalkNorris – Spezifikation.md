# ChalkNorris – Spezifikation einer DSGVO-konformen Classroomscreen-Alternative

Dec 11, 2026 · @Harald

## Ziel und Rahmen

Gebaut wird eine selbst gehostete Web-App (**Name: ChalkNorris**) für interaktive Displays und Beamer: Lehrkräfte stellen Screens aus Widgets zusammen, speichern und ordnen sie und spielen Unterrichtsabläufe mit Zeitvorgaben automatisch ab. Sie ersetzt Classroomscreen und läuft vollständig auf einem eigenen Webserver mit PHP und MySQL, ohne jede Verbindung zu Drittanbietern.

**Verbindliche Vorgaben**

- **DSGVO:** Keine externen Requests zur Laufzeit. Alle Schriften, JavaScript-, CSS-, Icon-, Sound- und Bilddateien liegen auf dem eigenen Server. Kein CDN, kein Google Fonts, keine Analytics, keine eingebetteten Fremd-Widgets per Default.
- **Zugang:** Selbstregistrierung ist möglich, ein Konto wird aber erst nach Freischaltung durch einen Admin nutzbar.
- **Kernfunktionen:** Screens speichern und in Ordnern organisieren; Todo-Liste, die Unterrichtssequenzen mit Zeitvorgaben automatisch durchläuft; mehrere Screens als Ablauf hintereinander, optional automatisch abgespielt; Abstimmungen per Tippen am Display und per QR-Code auf iPads oder Handys (wie Mentimeter).
- **Zielgeräte:** i3-Displays (Browser, Touch), Beamer am Lehrer-Mac, iPads der Schüler (Safari). Bedienung muss mit Finger und Maus funktionieren.
- **Sprache der Oberfläche:** Deutsch. Texte für Schüler in Du-Form.

**Hinweise für Claude Code**

- Arbeite die Phasen am Ende in Reihenfolge ab und halte nach jeder Phase einen lauffähigen Stand.
- Lege eine `CLAUDE.md` im Repo an, die diese Spezifikation kurz zusammenfasst und die Kernregeln (keine externen Ressourcen, Prepared Statements, CSRF) festhält.
- Bei Unklarheiten: die einfachere, datensparsamere Lösung wählen und im Code mit `// TODO(Entscheidung):` markieren.

## Vorbild: Funktionsumfang von Classroomscreen

Classroomscreen bietet 26 Widgets auf einem frei gestaltbaren Hintergrund, gespeicherte Screens in Decks und Ordnern sowie Umfragen mit Fernabstimmung. Geprüft am 11.12.2026 in der Web-App (Pro-Konto) und auf der [Preisseite](https://classroomscreen.com/pricing).

| Bereich | Classroomscreen | ChalkNorris (Ziel) |
| --- | --- | --- |
| Widgets Standardleiste | Hintergrund, Umfrage, Zufälliger Name, Lautstärke, Bild, Text, Arbeitssymbole, Ampel, Tagesablauf, Timer, Uhr | alle übernehmen |
| Widgets unter „Mehr“ | Kalender, Würfel, PDF, Zeichnung, Einbetten, Ereignis-Countdown, Gruppen machen, Hyperlink, QR, Anzeigetafel, Stickers, Stoppuhr, Video, Visueller Timer, Webcam | alle außer „Einbetten“ (nur Admin-Whitelist) |
| Tagesablauf ([Hilfe](https://help.classroomscreen.com/article/168-timetable)) | Liste, Checkliste oder zeitgesteuerter Ablauf mit Pausen | ausgebaut zur Todo-Liste mit Autoplay |
| Umfrage ([Hilfe](https://help.classroomscreen.com/article/23-poll)) | Multiple Choice (bis 5 Optionen), Smileys, Wahr/Falsch; Abstimmung per Tafel-Buttons oder remote; anonym | übernehmen, plus Wortwolke, Skala, Freitext, QR-Beitritt |
| Screens | Decks mit mehreren Screens, Blättern per Pfeil, Ordner, Teilen, Papierkorb 30 Tage | übernehmen, plus automatischer Ablauf mit Zeiten |
| Klassenlisten | Namenslisten für Zufallsname und Gruppen | übernehmen, nur Vornamen/Kürzel empfohlen |
| Gestaltung | Hintergründe (Bild, Farbe, Video, Karussell), Widget-Themes, Annotationsleiste, Vorlagenbibliothek | übernehmen, Vorlagen von Admin gepflegt |
| Bedienung | Tastaturkürzel, Vollbild, eigene Widget-Leiste | übernehmen |

Ein automatisches Abspielen mehrerer Screens nach Zeitplan bietet Classroomscreen nicht: Dort blättert die Lehrkraft manuell. Das ist der wichtigste Mehrwert der eigenen Lösung.

## Technik und Architektur

Die App ist ein PHP-8.2-Backend mit MySQL 8 (oder MariaDB 10.6+) und einer JSON-API; das Frontend ist Vanilla-JavaScript (ES-Module) ohne Build-Zwang. Sie läuft auf einem normalen Shared- oder Managed-Webserver (z. B. Mittwald) ohne Node, Docker oder WebSocket-Dienst.

**Stack**

- PHP 8.2+, PDO mit Prepared Statements, Composer nur für wenige geprüfte Pakete (z. B. `endroid/qr-code` für QR serverseitig, `phpmailer/phpmailer` für Mails über den schuleigenen SMTP).
- Kein Framework nötig; schlanker eigener Router (`public/index.php`) und Controller. Alternativ Slim 4, falls Claude Code das sauberer findet.
- Frontend: Vanilla JS, eigenes CSS mit CSS-Variablen. Drag & Drop und Resize über Pointer Events (Touch und Maus). Optional lokal abgelegte Bibliotheken: SortableJS, Chart.js – als Dateien im Repo, nie per CDN.
- Echtzeit für Abstimmungen: Polling alle 2 s per `fetch` (robust auf jedem Shared Hosting). Server-Sent Events als optionale Verbesserung, falls der Server sie zulässt.
- Schriften: z. B. „Inter“ und „Atkinson Hyperlegible“ als WOFF2 in `public/assets/fonts/`, per `@font-face` eingebunden.
- Icons: lokales SVG-Sprite (z. B. Lucide oder Tabler Icons, MIT-Lizenz, als Dateien kopiert).
- Sounds für Timer/Alarm: lokale MP3/OGG-Dateien.

**Verzeichnisstruktur**

```
/app            Controller, Services, Models, Views (außerhalb Webroot)
/config         config.php (DB, SMTP, Basis-URL) – nicht im Git
/migrations     SQL-Migrationen, nummeriert
/public         Webroot: index.php, vote.php, assets/
/public/assets  css/, js/, fonts/, icons/, sounds/, vendor/
/storage        Uploads (Bilder, PDFs), außerhalb Webroot, Auslieferung per PHP mit Rechteprüfung
/tests          PHPUnit + einfache Playwright-Smoke-Tests
```

**Prüfung „alles lokal“**

- Strenger Content-Security-Policy-Header: `default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; frame-src 'self'` (erweiterbar nur über die Admin-Whitelist für Einbettungen).
- Ein Skript `bin/check-external.php` durchsucht Templates, CSS und JS nach `http://` und `https://` außerhalb der eigenen Domain und schlägt bei Treffern fehl.

## Rollen, Registrierung und Freischaltung

Lehrkräfte registrieren sich selbst; ihr Konto bleibt gesperrt, bis ein Admin es freischaltet. Schüler haben kein Konto und nehmen an Abstimmungen nur über einen Raumcode teil.

| Rolle | Darf |
| --- | --- |
| Admin | Konten freischalten, ablehnen, sperren, löschen; Rollen vergeben; Vorlagen, Hintergründe und Einbettungs-Whitelist pflegen; Einstellungen (Registrierung an/aus, erlaubte Mail-Domains, Speicherlimits); Protokoll einsehen |
| Lehrkraft | eigene Screens, Abläufe, Ordner, Klassenlisten, Medien verwalten; teilen; präsentieren; Abstimmungen starten |
| Teilnehmer (anonym) | per QR/Code abstimmen, kein Login, keine personenbezogenen Daten |

**Ablauf Registrierung**

1. Formular: Name, dienstliche E-Mail, Passwort (min. 12 Zeichen), Zustimmung zur Datenschutzerklärung. Optional Pflicht-Domain (z. B. nur `@schickhardt-gymnasium.de`), einstellbar durch Admin.
2. Bestätigungslink per Mail (24 h gültig) → Status `email_verified`.
3. Admin erhält eine Mail „Neue Registrierung wartet auf Freischaltung“ und sieht sie im Admin-Bereich unter „Offene Anfragen“.
4. Admin klickt „Freischalten“ oder „Ablehnen“ (mit optionalem Grund) → Mail an die Person. Status `active` bzw. `rejected`.
5. Login erst ab Status `active`. Abgelehnte und unbestätigte Konten werden nach 30 Tagen automatisch gelöscht (Cronjob).

**Kontofunktionen**

- Passwort-Hashing mit `password_hash()` (Argon2id, Fallback bcrypt); Passwort vergessen per Mail-Token (1 h).
- Login-Drosselung: nach 5 Fehlversuchen 15 Minuten Sperre pro Konto und IP.
- Sitzungen: HttpOnly-, Secure-, SameSite=Lax-Cookie; Abmeldung nach 8 h Inaktivität (übersteht das Beenden des Browsers, weil iPads und Handys ihn im Hintergrund schließen; QR-Anmeldung am Display endet dagegen mit dem Browser); Option „Auf diesem Gerät angemeldet bleiben“ (30 Tage) für das eigene Lehrer-Gerät.
- Präsentationslink: Ein Screen oder Ablauf kann über einen geheimen Link ohne Login auf einem Display geöffnet werden (nur Anzeige, widerrufbar), damit sich niemand auf einem fremden i3-Display anmelden muss.
- Eigenes Konto löschen inkl. aller Daten; Export aller eigenen Screens als JSON.
- Erster Admin wird beim Setup per CLI angelegt: `php bin/create-admin.php`.

## Screens, Widgets und Editor

Ein Screen ist eine 16:9-Fläche mit Hintergrund und frei platzierten Widgets; Position und Größe werden relativ (Prozent) gespeichert, damit er auf jedem Display gleich aussieht.

**Editor**

- Unten eine Widget-Leiste wie bei Classroomscreen, frei konfigurierbar pro Nutzer; „Mehr“ öffnet alle Widgets.
- Widgets verschieben, skalieren, in den Vordergrund holen, duplizieren, sperren, löschen. Einstellungen über ein Zahnrad am Widget.
- Automatisches Speichern (Debounce 1 s) und Rückgängig/Wiederholen (Strg+Z / Strg+Umschalt+Z).
- Vollbildmodus, Tastaturkürzel (Übersicht mit „K“), Annotationsleiste zum Darüberzeichnen.
- Hintergründe: Farbe, Verlauf, eigenes Bild, mitgelieferte Bilder, lokales Video; Karussell aus mehreren Bildern.
- Widget-Themes (Farbschema) pro Screen.

**Widgets (Version 1)**

| Widget | Funktion |
| --- | --- |
| Text | Rich Text (fett, Listen, Größe, Farbe), optional Formeln in LaTeX über lokal abgelegtes KaTeX |
| Timer | Countdown mit +/−, Wiederholungen, Alarmton, Signal an Ablaufsteuerung |
| Visueller Timer | Kreisscheibe, die abläuft |
| Stoppuhr | Zählt hoch, Runden |
| Uhr | digital/analog, 24 h |
| Kalender / Ereignis-Countdown | Datum, Tage bis Ereignis |
| Ampel | Rot/Gelb/Grün per Tippen |
| Arbeitssymbole | Stillarbeit, Flüstern, Partnerarbeit, Gruppenarbeit, Plenum usw. als lokale SVG |
| Lautstärke | Mikrofonpegel im Browser, Schwelle mit Warnung; Audio verlässt nie das Gerät |
| Zufälliger Name | aus Klassenliste, ohne Wiederholung bis alle dran waren |
| Gruppen machen | n Gruppen oder Gruppen à n Personen aus Klassenliste |
| Würfel | 1–6 Würfel |
| Glücksrad | eigene Felder (Eingabe oder CSV) oder Klassenliste; animiert; gezogene Felder bleiben, ausgegraut oder entfernt; sechs Designs; Ton abschaltbar |
| Helfersystem | Kacheln je Kind (Vornamen) oder Gruppe mit Status arbeitet / braucht Hilfe / fertig / kann helfen; Antippen an der Tafel oder per iPad (Join-Code wie bei Abstimmungen, siehe DSGVO) |
| Anzeigetafel | Punktestand für Teams |
| Bild / PDF / Video | nur Uploads auf eigenen Server; PDF seitenweise über lokal abgelegtes PDF.js |
| Zeichnung | Freihand, Farben, Radierer, als Bild speicherbar |
| QR | QR-Code aus eingegebenem Link, lokal erzeugt |
| Hyperlink | Button, der Link in neuem Tab öffnet |
| Stickers | lokale Emoji-/Sticker-Grafiken |
| Webcam | Dokumentenkamera-Ersatz, Stream nur lokal im Browser |
| Einbetten | iframe nur für Domains auf der Admin-Whitelist, standardmäßig aus |
| Todo-Liste | siehe eigenes Kapitel |

**Spiele** (gemeinsam am Display, keine Schülergeräte; Spielstände nur im Browser, nicht am Server)

| Spiel | Funktion |
| --- | --- |
| Galgenmännchen | Begriff raten über Bildschirmtastatur (A–Z, Ä, Ö, Ü, ß) oder Tastatur; Bild wahlweise Galgen oder schmelzender Schneemann; Hinweis auf Knopfdruck |
| Buchstabensalat | Buchstaben eines Begriffs in die richtige Reihenfolge tippen; Tipp, Lösung |
| Wortsuchgitter | Begriffe im Gitter finden (Ziehen oder Anfang/Ende antippen); drei Schwierigkeitsstufen; Umlaute als AE/OE/UE |
| Memory | Paare aus Begriff und Hinweis; Teams abwechselnd |
| Quiz-Raster | Kategorien × Punktwerte (wie „Jeopardy“), Punkte an Teams |
| Reihenfolge | Einträge sortieren (Ziehen oder Pfeile), dann prüfen |
| Bild aufdecken | Bild unter nummerierten Feldern, Felder einzeln oder zufällig aufdecken |

Die vier Begriffsspiele teilen das Format der Karteikarten („Begriff | Hinweis“). In den Einstellungen lassen sich Begriffe aus anderen Spielen oder Karteikarten des Ablaufs übernehmen, und mit einem Klick wird ein anderes Spiel mit denselben Begriffen eingefügt. Memory und Quiz-Raster geben Punkte an eine Anzeigetafel auf demselben Screen weiter, wenn die Teamnamen übereinstimmen.
| Abstimmung | siehe eigenes Kapitel |

**Erweiterbarkeit**

Jedes Widget ist ein ES-Modul in `public/assets/js/widgets/<typ>.js` mit einer einheitlichen Schnittstelle: `render(container, config, state)`, `settings(config)` für den Einstellungsdialog, `serialize()`, sowie optionale Ereignisse `onStart`, `onEnd`, `onTick` für die Ablaufsteuerung. Neue Widgets (z. B. später Physik-Widgets wie Messwerttabelle oder Einheitenrechner) werden nur durch eine neue Datei plus Eintrag in `widgets/registry.js` ergänzt.

## Organisation: Ordner, Screens, Teilen

Jede Lehrkraft verwaltet ihre Screens und Abläufe in einer Bibliothek mit verschachtelten Ordnern, Suche und Papierkorb.

- **Bibliothek (Startseite nach Login):** Begrüßung, „Neu erstellen“ (leer, aus Vorlage), Liste aller Abläufe mit Vorschaubildern ihrer Screens, wie im Classroomscreen-Dashboard.
- **Ordner:** beliebig tief, farbig markierbar, per Drag & Drop umsortieren; z. B. „Physik 9b“, „NWT 10“, „Schuljahr 26/27“.
- **Sortierung und Filter:** nach Erstellt, Zuletzt benutzt, Name; Filter nach Ordner und Schlagwort; Suche über Titel und Textinhalte.
- **Vorschaubilder:** werden beim Speichern im Browser per Canvas gerendert und als kleines WebP hochgeladen.
- **Duplizieren, Umbenennen, Verschieben** für Screens, Abläufe und Ordner.
- **Papierkorb:** Gelöschtes 30 Tage wiederherstellbar, dann endgültig gelöscht (Cronjob).
- **Teilen im Kollegium:** einen Ablauf als Kopie an eine andere Lehrkraft schicken oder in einen gemeinsamen Fachschaftsordner (z. B. „Fachschaft Physik“) legen; Rechte „ansehen/kopieren“ oder „bearbeiten“.
- **Vorlagen:** Admin kann jeden Screen als Vorlage veröffentlichen; Lehrkräfte sehen sie unter „Aus Vorlage“.
- **Klassenlisten:** eigene Listen (z. B. „9b“) mit Vornamen oder Kürzeln; Hinweis in der Oberfläche, keine Nachnamen zu verwenden. Import per Einfügen aus der Zwischenablage (ein Name pro Zeile).
- **Medien:** eigene Mediathek je Lehrkraft (Bilder, PDFs, Videos, Sounds) mit Speicherkontingent (Standard 500 MB, vom Admin änderbar).
- **Import/Export:** Ablauf als `.chalk`-Datei (ZIP mit JSON und Medien) exportieren und importieren, z. B. zum Austausch zwischen Schulen.

## Todo-Liste mit Unterrichtssequenzen (Kernfunktion)

Die Todo-Liste zeigt den Stundenablauf als Schritte mit Dauer und kann sie manuell oder automatisch nacheinander durchlaufen: Der aktive Schritt ist hervorgehoben, ein Countdown läuft, danach geht es selbständig zum nächsten.

**Daten je Schritt**

- Titel (z. B. „Versuch aufbauen“), optionale Beschreibung
- Dauer in Minuten:Sekunden (oder „ohne Zeit“ = wartet auf Klick)
- Sozialform als Arbeitssymbol (Einzel, Partner, Gruppe, Plenum)
- optional verknüpfter Screen aus demselben Ablauf (Sprung beim Start des Schritts)
- optionaler Ton am Ende, optional „1 Minute vorher“-Hinweis
- Typ „Pause“ für Übergänge

**Modi**

| Modus | Verhalten |
| --- | --- |
| Liste | nur Anzeige |
| Checkliste | Schritte per Tippen abhaken |
| Zeitplan manuell | Lehrkraft startet jeden Schritt per Tippen, Countdown läuft je Schritt |
| Zeitplan automatisch | nach Start laufen alle Schritte nacheinander ab; nach Ablauf wird der Schritt abgehakt und der nächste gestartet |
| Uhrzeit-gebunden | Schritte haben feste Startzeiten (z. B. 08:00, 08:10); Start erfolgt nach Systemuhr |

**Steuerung während des Ablaufs**

- Start, Pause, Fortsetzen, Schritt überspringen, zurück, „+1 min“ / „−1 min“ am laufenden Schritt
- Anzeige: verbleibende Zeit des Schritts, Gesamtrestzeit, voraussichtliches Ende als Uhrzeit
- Puffer-Logik: Wird ein Schritt verlängert, verschieben sich alle folgenden; die Anzeige warnt, wenn das Stundenende (einstellbar, z. B. 45 oder 90 min) überschritten wird
- Fortschrittsbalken über die gesamte Stunde
- Darstellung skalierbar: kompakt (nur aktueller und nächster Schritt) oder vollständig

**Technik**

- Zeitmessung immer über Zeitstempel (`performance.now()` bzw. Startzeit + Dauer), nie durch Hochzählen von `setInterval`, damit kein Drift entsteht und ein Neuladen den Stand wiederherstellt.
- Laufzustand (aktiver Schritt, Startzeit, Pausen) wird im `localStorage` des Displays und zusätzlich am Server gespeichert, damit ein Browser-Neustart den Ablauf fortsetzt.
- Die Todo-Liste sendet Ereignisse (`step:start`, `step:end`, `list:end`) an die zentrale Ablaufsteuerung; so kann sie Screens wechseln (nächstes Kapitel).
- Bildschirm wach halten mit der Screen Wake Lock API, solange ein Ablauf läuft.

## Abläufe: mehrere Screens hintereinander

Ein Ablauf (entspricht dem „Screen-Deck“ bei Classroomscreen) ist eine geordnete Folge von Screens. Jeder Screen hat optional eine Dauer, und der Ablauf kann manuell geblättert oder automatisch abgespielt werden.

**Bearbeiten**

- Screens im Ablauf als Leiste mit Vorschaubildern; Reihenfolge per Drag & Drop; Screen hinzufügen (neu, Kopie, aus Bibliothek, aus Vorlage).
- Pro Screen: Titel, Dauer (mm:ss oder „bis Klick“), Übergang (keiner, Überblenden), Aktion beim Betreten (z. B. Timer-Widget automatisch starten, Abstimmung öffnen).
- Gesamtdauer des Ablaufs wird angezeigt.

**Präsentieren**

| Modus | Verhalten |
| --- | --- |
| Manuell | Blättern per Pfeiltasten, Wischgeste oder Pfeil-Buttons unten rechts |
| Automatisch | jeder Screen wird für seine Dauer gezeigt, dann folgt der nächste; Screens ohne Dauer warten auf Klick |
| Gesteuert durch Todo-Liste | eine Todo-Liste im Ablauf ist „Taktgeber“: Startet ein Schritt mit verknüpftem Screen, springt die Anzeige dorthin; die Liste bleibt als Overlay sichtbar |
| Schleife | am Ende wieder von vorn (z. B. Pausen- oder Infoscreen) |

- Steuerleiste beim Präsentieren: Start/Pause, Zurück/Weiter, Restzeit des Screens, Gesamtfortschritt; blendet sich nach 3 s ohne Bewegung aus.
- Ein gemeinsames Overlay (oben rechts, abschaltbar) zeigt den aktuellen Todo-Schritt und dessen Countdown auf jedem Screen.
- Fernbedienung: Die Lehrkraft kann den laufenden Ablauf vom eigenen iPad steuern. Sie öffnet dazu am iPad die Steuerseite des Ablaufs (eingeloggt); Befehle laufen über den Server (Polling), das Display folgt.

**Zentrale Ablaufsteuerung (Frontend)**

Ein `PlaybackController` hält den Zustand (aktueller Screen, aktiver Todo-Schritt, Startzeiten, Pausen) und ist die einzige Stelle, die Screens wechselt. Widgets und Todo-Liste melden Ereignisse an ihn; er entscheidet nach den Regeln des Ablaufs. Den Zustand spiegelt er alle 5 s und bei jedem Wechsel an `POST /api/playback/{id}/state`.

## Abstimmungen am Display und per QR-Code

Abstimmungen laufen auf zwei Wegen gleichzeitig: Schüler tippen am Display auf Antwort-Buttons, oder sie scannen einen QR-Code und stimmen am iPad oder Handy ab, ohne Konto und anonym.

**Fragetypen (Version 1)**

| Typ | Eingabe | Anzeige |
| --- | --- | --- |
| Multiple Choice | 2–6 Optionen, Einfach- oder Mehrfachwahl | Balken, optional Prozent |
| Wahr/Falsch | 2 Buttons | Balken |
| Smileys | 3 oder 5 Gesichter | Balken |
| Skala | 1–10 Schieberegler | Mittelwert + Verteilung |
| Wortwolke | Freitext bis 25 Zeichen, bis 3 Eingaben pro Gerät | Wortwolke, gleiche Wörter größer |
| Offene Frage | Freitext bis 280 Zeichen | Karten, die Lehrkraft einzeln einblenden kann |

**Abstimmen am Display**

- Große Tipp-Buttons am Widget; jede Berührung = eine Stimme; kurze Sperre von 0,5 s gegen Doppeltippen.

**Abstimmen per QR-Code (wie Mentimeter)**

1. Lehrkraft öffnet die Abstimmung → Server erzeugt eine Sitzung mit 6-stelligem Code (ohne verwechselbare Zeichen wie 0/O, 1/I).
2. Widget zeigt QR-Code und Kurz-URL, z. B. `https://chalknorris.schule.de/v/482913`; der QR wird serverseitig oder mit lokaler JS-Bibliothek erzeugt, nie über einen fremden Dienst.
3. Schüler-Seite `vote.php`: schlank, ohne Login, große Buttons, funktioniert in Safari auf iPad und iPhone; Text in Du-Form („Tipp deine Antwort an“).
4. Eine Stimme pro Gerät: zufällige Geräte-ID im `localStorage` plus Cookie der Sitzung; keine IP-Speicherung in der Datenbank.
5. Ergebnisse aktualisieren sich am Display per Polling alle 2 s (ändert sich nur, wenn neue Stimmen da sind: ETag/`since`-Parameter).
6. Lehrkraft-Steuerung: Öffnen, Schließen, Ergebnisse verbergen/zeigen, Zurücksetzen, Frage wechseln. Nach Schließen zeigt die Schüler-Seite „Abstimmung beendet“.

**Mehrere Fragen nacheinander**

Eine Abstimmung kann mehrere Fragen enthalten (Quiz-artig). Die Lehrkraft schaltet weiter; die Schüler-Geräte folgen automatisch zur nächsten Frage. Im automatischen Ablauf kann jede Frage eine Dauer haben.

**Datenschutz und Moderation**

- Keine Namen, keine Konten, keine IPs; Sitzungen und Stimmen werden 24 h nach Schließen automatisch gelöscht (nur die aggregierten Ergebnisse bleiben am Screen gespeichert, wenn die Lehrkraft das will).
- Freitext: einfache Wortfilterliste (vom Admin pflegbar), Lehrkraft kann einzelne Einträge ausblenden, bevor sie sichtbar werden (Option „Moderation vor Anzeige“).
- Rate-Limit am Abstimm-Endpunkt (z. B. 30 Anfragen pro Minute und Gerät).

## Datenmodell (MySQL)

Das Schema hat 16 Tabellen; der Inhalt eines Screens (Widgets mit Position und Einstellungen) liegt als JSON-Spalte, alles Organisatorische relational. Alle Tabellen nutzen `utf8mb4`, InnoDB, `created_at`/`updated_at` und Fremdschlüssel mit `ON DELETE CASCADE`, wo sinnvoll.

| Tabelle | Wichtige Spalten |
| --- | --- |
| `users` | id, name, email (unique), password\_hash, role (`admin`/`teacher`), status (`pending_email`/`email_verified`/`active`/`rejected`/`disabled`), approved\_by, approved\_at, last\_login\_at, storage\_quota\_mb |
| `user_tokens` | id, user\_id, type (`verify`/`reset`/`remember`/`present`), token\_hash, expires\_at |
| `folders` | id, user\_id, parent\_id, name, color, sort\_order, is\_shared, deleted\_at |
| `folder_members` | folder\_id, user\_id, permission (`view`/`edit`) |
| `decks` (Abläufe) | id, user\_id, folder\_id, title, play\_mode (`manual`/`auto`/`todo`/`loop`), lesson\_minutes, settings JSON, last\_used\_at, deleted\_at |
| `screens` | id, deck\_id, position, title, duration\_sec (NULL = bis Klick), transition, background JSON, content JSON (Widgets), thumbnail\_path, deleted\_at |
| `todo_lists` | id, screen\_id, widget\_uid, mode, settings JSON |
| `todo_steps` | id, todo\_list\_id, position, title, description, duration\_sec, start\_time (für uhrzeit-gebunden), social\_form, linked\_screen\_id, is\_break, sound |
| `playback_states` | deck\_id, device\_key, state JSON, updated\_at |
| `class_lists` | id, user\_id, name, names JSON |
| `media` | id, user\_id, type, original\_name, path, size\_bytes, mime |
| `polls` | id, screen\_id, widget\_uid, questions JSON, status (`draft`/`open`/`closed`), join\_code (unique, 6 Zeichen), current\_question, results\_visible, opened\_at, closed\_at |
| `poll_votes` | id, poll\_id, question\_index, device\_hash, answer JSON, created\_at (24 h nach Schließen gelöscht) |
| `helper_boards` | id, screen\_id, widget\_uid, mode (`names`/`groups`), tiles JSON (nur während offener Sitzung), status, join\_code (eindeutig zusammen mit `polls`), opened\_at, closed\_at |
| `helper_states` | board\_id, tile\_id, status, name (Gruppenname), changed\_at (beim Beenden, spätestens nach 4 h gelöscht) |
| `helper_claims` | board\_id, device\_hash (HMAC je Sitzung), tile\_id – welches Gerät welchen Namen gewählt hat (ebenso gelöscht) |
| `templates`, `settings`, `audit_log` | Vorlagen (verweisen auf Deck), Schlüssel-Wert-Einstellungen, Admin-Aktionen (wer, was, wann) |

Todo-Schritte liegen relational statt im Screen-JSON, weil die Ablaufsteuerung sie direkt abfragt und Dauern auswertet. Migrationen als nummerierte SQL-Dateien plus `bin/migrate.php`.

**API (Auszug)**

- `POST /api/auth/register`, `/login`, `/logout`, `/verify`, `/reset`
- `GET|POST /api/admin/users`, `POST /api/admin/users/{id}/approve|reject|disable`
- `GET|POST|PATCH|DELETE /api/folders`, `/api/decks`, `/api/screens`, `/api/media`, `/api/class-lists`
- `PATCH /api/decks/{id}/order` (Reihenfolge der Screens)
- `GET|PUT /api/playback/{deckId}/state`, `POST /api/playback/{deckId}/command` (Fernbedienung)
- `POST /api/polls/{id}/open|close|reset|next`, `GET /api/polls/{id}/results?since=`
- Öffentlich: `GET /v/{code}` (Abstimmung oder Helfersystem), `POST /api/vote/{code}`, `GET`/`POST /api/helper/{code}`

## Sicherheit und DSGVO-Umsetzung

Die App verarbeitet nur Namen und Dienst-Mails der Lehrkräfte sowie optional Vornamen in Klassenlisten; Schülergeräte hinterlassen bei Abstimmungen nur anonyme Stimmen, die nach 24 h gelöscht werden. Ausnahme Helfersystem (nur nach „Für iPads öffnen“): Vornamen bzw. Gruppennamen und der Arbeitsstand liegen während der Sitzung auf dem Server; Schülergeräte sehen die Namen, nie den Status der anderen; ein Name pro Gerät und (bei Vornamen) ein Gerät pro Name über einen HMAC-Hash der Geräte-ID je Sitzung, keine IPs; Löschung beim Beenden, spätestens nach 4 h.

**Sicherheit**

- Alle SQL-Zugriffe über PDO Prepared Statements; Ausgaben mit `htmlspecialchars` bzw. `textContent` im Frontend; Rich Text serverseitig mit einer Whitelist bereinigt (z. B. HTML Purifier lokal per Composer).
- CSRF-Token für alle zustandsändernden Requests eingeloggter Nutzer.
- Rechteprüfung in jedem Controller: Zugriff nur auf eigene oder geteilte Objekte; Admin-Endpunkte nur für `role = admin`.
- Uploads: Typ per `finfo` prüfen, nur Bild/PDF/Video/Audio-Whitelist, max. Größe einstellbar, zufällige Dateinamen, Speicherung außerhalb des Webroots, SVG-Uploads nicht erlaubt.
- Header: CSP (siehe Technik), `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `Permissions-Policy` (Mikrofon und Kamera nur `self`), HSTS.
- Nur HTTPS.

**DSGVO**

- Keine externen Ressourcen, kein Tracking, nur technisch notwendige Cookies → kein Cookie-Banner nötig.
- Seiten „Datenschutz“ und „Impressum“ mit vom Admin editierbarem Text; Vorlage mit Platzhaltern (Verantwortliche Stelle = Schule, Zweck, Rechtsgrundlage Art. 6 Abs. 1 lit. e DSGVO i. V. m. Landesrecht, Speicherfristen, Betroffenenrechte).
- Datensparsamkeit: keine IP-Adressen in der Datenbank; Webserver-Logs nach 7 Tagen löschen (Hinweis für den Betreiber in der README).
- Löschfristen per Cronjob `bin/cleanup.php` (täglich): Stimmen 24 h nach Schließen, Papierkorb nach 30 Tagen, unbestätigte/abgelehnte Konten nach 30 Tagen, abgelaufene Tokens sofort.
- Auskunft und Löschung: Jede Lehrkraft kann ihre Daten als ZIP exportieren und ihr Konto löschen.
- Lautstärke und Webcam verarbeiten Audio/Video ausschließlich im Browser; nichts wird gespeichert oder übertragen.
- README enthält eine kurze Vorlage für den Eintrag ins Verzeichnis der Verarbeitungstätigkeiten der Schule.
- Hosting in Deutschland oder der EU (z. B. Mittwald); dafür ist ein Auftragsverarbeitungsvertrag mit dem Hoster nötig.

Die rechtliche Bewertung bleibt beim Datenschutzbeauftragten der Schule; die App liefert die technischen Voraussetzungen.

## Umsetzungsphasen und Abnahme

Claude Code baut die App in sechs Phasen; jede endet mit einem lauffähigen Stand, Tests und einem Commit.

| Phase | Inhalt | Abnahme |
| --- | --- | --- |
| 1 Grundgerüst | Verzeichnisse, Router, Config, Migrationen, Layout, lokale Fonts/Icons, CSP, `check-external.php` | Startseite lädt; Netzwerk-Tab zeigt nur Requests an eigene Domain; Check-Skript grün |
| 2 Konten | Registrierung, Mail-Bestätigung, Admin-Freischaltung, Login, Passwort vergessen, Admin-Nutzerliste, `create-admin.php` | Neue Registrierung kann sich erst nach Freischaltung anmelden; Ablehnung löst Mail aus |
| 3 Screens und Editor | Bibliothek, Ordner, Abläufe, Screen-Editor mit Basis-Widgets (Text, Timer, Uhr, Ampel, Arbeitssymbole, Bild, QR, Zufälliger Name, Gruppen), Autosave, Vorschaubilder, Papierkorb | Screen bauen, speichern, in Ordner verschieben, neu laden – alles identisch |
| 4 Todo-Liste und Abläufe | Todo-Widget mit allen Modi, PlaybackController, automatischer Screen-Wechsel, Overlay, Fortsetzen nach Neuladen, Wake Lock | Testablauf mit 3 Screens und 4 Schritten (je 20 s) läuft ohne Eingriff durch; nach F5 wird an der richtigen Stelle fortgesetzt; „+1 min“ verschiebt das Ende |
| 5 Abstimmungen | Umfrage-Widget, Schüler-Seite, QR, Join-Code, Polling, alle Fragetypen, Moderation, Löschung | 25 gleichzeitige Abstimmungen von iPads in Safari werden binnen 3 s angezeigt; zweite Stimme vom selben Gerät wird abgewiesen |
| 6 Rest und Feinschliff | restliche Widgets, Teilen, Vorlagen, Klassenlisten, Medien, Import/Export, Fernbedienung, Datenschutzseiten, Cronjobs, README mit Installationsanleitung | Installation auf frischem Webspace nach README in unter 30 min |

**Querschnittliche Anforderungen**

- Bedienung per Touch auf i3-Display und iPad getestet (Buttons mind. 44 × 44 px).
- Läuft in aktuellem Chrome, Edge, Safari (macOS und iPadOS) und Firefox.
- Barrierearm: ausreichender Kontrast, Tastaturbedienung im Editor.
- Code-Kommentare und Oberfläche auf Deutsch, Bezeichner im Code auf Englisch.

**Später (nicht Version 1)**

- Physik-Widgets (Messwerttabelle mit Diagramm, Einheitenumrechner, Formelsammlung)
- Live-Zusammenarbeit an Screens
- Anmeldung über Moodle oder Schul-SSO
