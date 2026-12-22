# Verzeichnis von Verarbeitungstätigkeiten – Vorlage für ChalkNorris

Vorlage nach Art. 30 Abs. 1 DSGVO für Schulen, die ChalkNorris selbst betreiben. Sie beschreibt, was die
Software verarbeitet (Stand: Version 0.25.4). Alle Stellen in **[eckigen Klammern]** füllt die Schule aus;
Rechtsgrundlagen und Fristen bitte mit der bzw. dem Datenschutzbeauftragten (DSB) abstimmen.

Die öffentliche Datenschutzerklärung (Administration → Einstellungen → „Vorlage einfügen“) ist davon getrennt
und muss zu diesem Verzeichnis passen.

> Hinweis: Diese Vorlage ist keine Rechtsberatung. Viele Länder geben für Schulen eigene Formulare vor
> (z. B. über das Kultusministerium oder die Schulträger). Dann die Angaben unten in dieses Formular übernehmen.

---

## A. Allgemeine Angaben

| | |
|---|---|
| Verantwortliche Stelle | [Name der Schule], [Anschrift], vertreten durch [Schulleitung] |
| Datenschutzbeauftragte/r | [Name, Kontakt] |
| Bezeichnung des Verfahrens | ChalkNorris – digitale Tafel- und Unterrichtsabläufe |
| Software | ChalkNorris [Version], Open Source (AGPL-3.0), selbst betrieben |
| Betrieb / Administration | [Name der Admin-Person(en)] |
| Adresse der Installation | [https://…] |
| Hoster (Auftragsverarbeiter) | [Hoster, Anschrift], Rechenzentrum in [Deutschland] – AV-Vertrag vom [Datum] |
| E-Mail-Versand | [SMTP-Server / Postfach, Anbieter] – AV-Vertrag [ja/nein/entfällt, Datum] |
| Datum der Erstellung / letzten Änderung | [Datum] |

**Zweck insgesamt:** Lehrkräfte erstellen Tafelbilder (Screens), Unterrichtsabläufe mit Zeitplan,
Abstimmungen und Unterrichtswerkzeuge und zeigen sie im Unterricht auf interaktiven Displays, Beamern
oder iPads.

**Rechtsgrundlage insgesamt:** Art. 6 Abs. 1 lit. e, Abs. 3 DSGVO i. V. m. [Landesdatenschutzgesetz,
Schulgesetz bzw. Schuldatenschutzverordnung des Landes]. Für Lehrkräfte zusätzlich [Vorschrift zum
Beschäftigtendatenschutz des Landes]. *[Mit der/dem DSB klären.]*

---

## B. Verarbeitungstätigkeiten

### 1. Konten der Lehrkräfte (Registrierung, Anmeldung, Verwaltung)

| | |
|---|---|
| Zweck | Zugang nur für Lehrkräfte der Schule; Freischaltung durch die Administration |
| Betroffene | Lehrkräfte, Referendarinnen und Referendare, Admin-Personen |
| Daten | Name, dienstliche E-Mail-Adresse, Passwort (nur als nicht umkehrbarer Hash), Rolle (Lehrkraft/Admin), Kontostatus mit optionaler Begründung, wer freigeschaltet hat und wann, Zeitpunkt der Mailbestätigung, der Zustimmung zur Datenschutzerklärung und der letzten Anmeldung, optional Profilbild oder Symbol, persönliche Einstellungen (z. B. Werkzeugleiste), Speicherkontingent |
| Herkunft | Lehrkraft selbst (Registrierung) bzw. Admin (Konto anlegen) |
| Empfänger | Admin-Personen der Schule; andere angemeldete Lehrkräfte sehen Name und Profilbild bei geteilten Ordnern und Vorlagen |
| Löschung | Konto: bis die Lehrkraft es unter „Mein Konto“ löscht oder die Administration es löscht. *[Regel festlegen, z. B. Löschung nach Ausscheiden aus dem Dienst durch die Administration.]* Unbestätigte und abgelehnte Registrierungen: automatisch nach 30 Tagen |
| Betroffenenrechte | Unter „Mein Konto“: Datenauskunft als ZIP-Datei, Änderung von Name/Passwort, Konto löschen (löscht alle eigenen Inhalte) |

**Anmeldung und Sitzungen**

| | |
|---|---|
| Sitzung | technisch notwendiges Cookie; Abmeldung nach 8 Stunden ohne Nutzung |
| „Angemeldet bleiben“ | optional, Token (nur als Hash gespeichert) gilt 30 Tage |
| Anmeldung am Display per Handy | QR-Code mit Einmal-Token (nur Hash), 5 Minuten gültig, nach Gebrauch gelöscht |
| Präsentationslink | Link ohne Anmeldung zu einem einzelnen Ablauf, gilt bis zum Widerruf durch die Lehrkraft |
| Mail-Bestätigung / Passwort zurücksetzen | Einmal-Token (nur Hash), 24 Stunden bzw. 1 Stunde gültig, danach automatisch gelöscht |

**Systemmails:** Bestätigung, Freischaltung, Ablehnung und Passwort-Reset gehen über [Mailserver] an die
dienstliche Adresse. Empfänger ist der Mailanbieter als Auftragsverarbeiter.

### 2. Unterrichtsinhalte (Screens, Abläufe, Ordner, Medien, Vorlagen)

| | |
|---|---|
| Zweck | Vorbereitung und Durchführung des Unterrichts |
| Betroffene | Lehrkräfte; Schülerinnen und Schüler nur, wenn Lehrkräfte personenbezogene Inhalte einfügen (siehe unten) |
| Daten | Screens mit Texten und Widgets, Abläufe, Todo-Listen mit Zeitplan, Ordner, hochgeladene Bilder, PDFs, Videos, Audio- und HTML-Dateien, Vorschaubilder, Zeitpunkt der letzten Nutzung, zuletzt angezeigter Stand einer Präsentation |
| Empfänger | nur die Lehrkraft selbst; Kolleginnen und Kollegen, mit denen sie einen Ordner teilt (Lesen oder Bearbeiten); alle Lehrkräfte bei von der Administration veröffentlichten Vorlagen |
| Löschung | durch die Lehrkraft; Papierkorb wird nach 30 Tagen endgültig geleert; Präsentationsstände nach 30 Tagen; Fernbedienungsbefehle nach 1 Stunde; mit dem Konto werden alle Inhalte gelöscht |

*Regel für Lehrkräfte festlegen:* [Keine Fotos, Noten oder sonstigen Schülerdaten in Screens und Medien
ablegen, außer …]. Die Software kann nicht erkennen, ob ein hochgeladenes Bild oder ein Text Personen zeigt.

### 3. Klassenlisten (Zufallsnamen, Gruppen, Helfersystem)

| | |
|---|---|
| Zweck | Zufällige Auswahl, Gruppeneinteilung und Kacheln im Helfersystem |
| Betroffene | Schülerinnen und Schüler |
| Daten | Name der Liste (z. B. „7b“) und Vornamen oder Kürzel, so wie die Lehrkraft sie einträgt |
| Herkunft | Lehrkraft |
| Empfänger | nur die Lehrkraft; Klassenlisten werden nicht geteilt |
| Löschung | durch die Lehrkraft bzw. mit dem Konto. *[Regel festlegen, z. B. zum Ende des Schuljahres löschen.]* |

*Empfehlung an Lehrkräfte:* nur Vornamen oder Kürzel, keine Nachnamen. Namen, die direkt in ein Widget
statt in eine Klassenliste getippt werden, liegen im Screen und bleiben bis zum Löschen des Screens.

### 4. Abstimmungen

| | |
|---|---|
| Zweck | Anonyme Umfragen, Quiz und Wortwolken im Unterricht |
| Betroffene | Schülerinnen und Schüler (ohne Konto), Lehrkräfte |
| Daten | Antwort; ein HMAC-Hash einer zufälligen Geräte-ID (im Browser des Schülergeräts gespeichert), damit jedes Gerät nur einmal abstimmt; **keine Namen, keine IP-Adressen** |
| Zugang | 6-stelliger Code oder QR-Code, nur solange die Abstimmung offen ist |
| Empfänger | Lehrkraft und die Klasse (Anzeige der zusammengefassten Ergebnisse an der Tafel) |
| Löschung | Stimmen 24 Stunden nach dem Schließen; vergessene Abstimmungen werden nach 24 Stunden automatisch geschlossen; der Code wird freigegeben |

Freitext-Antworten (z. B. Wortwolke) laufen durch den Wortfilter der Administration; die Lehrkraft kann
einzelne Antworten ausblenden. Schülerinnen und Schüler könnten dennoch ihren Namen eintippen; die Antwort
bleibt dann bis zur Löschung nach 24 Stunden gespeichert.

### 5. Helfersystem mit Schüler-iPads

Gilt nur, wenn die Lehrkraft im Widget „Schüler-iPads erlauben“ einschaltet (Standard: aus) und
„Für iPads öffnen“ wählt. Ohne diese Einstellung bleibt alles im Browser der Tafel; es wird nichts an den
Server geschickt.

| | |
|---|---|
| Zweck | Schülerinnen und Schüler melden ihren Arbeitsstand („arbeitet“, „braucht Hilfe“, „fertig“, „kann helfen“) vom iPad an die Tafel |
| Betroffene | Schülerinnen und Schüler, Lehrkraft |
| Daten | Vornamen aus der Klassenliste **oder** selbst gewählte Gruppennamen (max. 20 Zeichen, Wortfilter); Arbeitsstand je Kachel mit Zeitpunkt der Änderung; je gewähltem Namen ein HMAC-Hash einer zufälligen Geräte-ID; **keine IP-Adressen** |
| Zugang | 6-stelliger Code bzw. QR-Code der Stunde. Wer den Code kennt, sieht die Namen, aber nicht den Arbeitsstand der anderen |
| Empfänger | Lehrkraft und Klasse (Anzeige an der Tafel) |
| Löschung | Namen, Arbeitsstände und Gerätezuordnungen beim Beenden durch die Lehrkraft, spätestens nach 4 Stunden automatisch |

### 6. Schutz vor Missbrauch und Protokolle

| | |
|---|---|
| Zweck | Schutz vor Passwort-Raten, Mail-Spam und Überlastung; Nachvollziehbarkeit von Admin-Aktionen |
| Betroffene | alle, die die Seite aufrufen; Lehrkräfte und Admin-Personen |
| Daten der Drosselung | HMAC-Hashes aus IP-Adresse bzw. E-Mail-Adresse mit einem Zähler, **keine IP-Adressen im Klartext** |
| Löschung der Drosselung | Anmeldung: 15 Minuten nach dem letzten Versuch bzw. nach Ablauf einer Sperre; Abstimmungen: nach 10 Minuten |
| Aktionsprotokoll | wer wann was getan hat (Registrierung, Mailbestätigung, Passwort geändert/zurückgesetzt, Profil geändert, Datenexport; Admin: Konto angelegt, Einstellungen, Mailserver, Vorlagen, Updates). Keine IP-Adressen. Einsehbar nur für Admins (die letzten 300 Einträge) |
| Löschung des Aktionsprotokolls | automatisch nach 12 Monaten. Beim Löschen eines Kontos werden E-Mail-Adresse und Ablehnungsgrund sofort aus den Einträgen über dieses Konto entfernt (auch bei Konten, die die Bereinigung löscht) |
| Protokolldateien | `storage/logs/*.log`: technische Fehlermeldungen (in seltenen Fällen mit Inhalten der Anfrage), Ausgabe des Cronjobs, im Entwicklungsbetrieb ohne Mailserver auch die Mails. Alle 30 Tage wird gewechselt, die Vorgängerdatei dabei gelöscht: Einträge sind höchstens etwa 60 Tage alt |
| Webserver-Protokolle des Hosters | IP-Adresse, Zeitpunkt, aufgerufene Adresse, Browserkennung. Löschung nach [7] Tagen *[beim Hoster prüfen und einstellen]* |

Die Wortfilter-Liste der Administration enthält keine personenbezogenen Daten.

### 7. Externe Inhalte (nur nach Freigabe durch die Administration)

Standardmäßig lädt ChalkNorris **nichts** von fremden Servern (keine CDNs, Schriften, Analyse- oder
Werbedienste). Die folgenden Funktionen sind aus, bis die Administration sie unter Einstellungen einschaltet.
Betroffen ist jeweils **nur das Präsentationsgerät** (Tafel/Beamer-Rechner); Schülergeräte sind nicht beteiligt.

| Funktion (Schalter) | Was übertragen wird | Empfänger | Drittland |
|---|---|---|---|
| Videos von YouTube | beim Abspielen bzw. bei „automatisch starten“: IP-Adresse der Schule, Geräte- und Browserangaben | Google Ireland Ltd. (youtube-nocookie.com) | USA möglich; [EU-US Data Privacy Framework prüfen] |
| Videos von Vimeo | wie oben | Vimeo.com, Inc. | USA; [Rechtsgrundlage prüfen] |
| Videos von anderen https-Servern | wie oben | Betreiber des jeweiligen Servers (z. B. eigene Nextcloud) | [je nach Server] |
| Widget „Einbetten“ (Domain-Liste) | IP-Adresse, Geräteangaben beim Anzeigen | Betreiber der eingetragenen Domains: [Liste, z. B. phet.colorado.edu] | [je nach Anbieter] |
| HTML-Dateien dürfen Bibliotheken nachladen | IP-Adresse, Geräteangaben beim Anzeigen | z. B. cdnjs.cloudflare.com, cdn.jsdelivr.net | USA möglich |

Freigegeben am [Datum] nach Rücksprache mit [DSB]. *[Nicht genutzte Zeilen streichen.]*

### 8. Hosting, Datensicherung und Updates

| | |
|---|---|
| Hosting | [Hoster] als Auftragsverarbeiter nach Art. 28 DSGVO; Datenbank und Dateien liegen in [Deutschland] |
| Datensicherung | [Sicherungen des Hosters: Häufigkeit, Aufbewahrungsdauer]. Gelöschte Daten können in Sicherungen bis zu deren Ablauf erhalten bleiben |
| Updates | Die Administration lädt Programm-Updates von GitHub (github.com/hhochwald-fmb/chalknorris). Dabei werden **keine** Daten der Schule übertragen; GitHub sieht nur die IP-Adresse des Servers |
| Löschfristen | werden täglich automatisch umgesetzt (Cronjob, Web-Cron-Adresse oder beim ersten Seitenaufruf des Tages) |

---

## C. Technische und organisatorische Maßnahmen (Art. 32 DSGVO)

**Vertraulichkeit**
- Verschlüsselte Übertragung (HTTPS); Cookies nur über HTTPS, `HttpOnly`, `SameSite`.
- Zugang nur nach Mailbestätigung und Freischaltung durch die Administration; optional nur Adressen der
  Schuldomain zulassen.
- Passwörter nur als Hash; Tokens (Bestätigung, Reset, „Angemeldet bleiben“, QR-Anmeldung) nur als Hash.
- Rechteprüfung bei jedem Zugriff: eigene oder ausdrücklich geteilte Inhalte; Admin-Funktionen nur für die
  Rolle Admin.
- Drosselung von Anmeldeversuchen und Mailversand; Ändern des Passworts meldet andere Sitzungen ab.
- Strenge Content-Security-Policy; keine Inline-Skripte; hochgeladene HTML-Dateien laufen abgeschottet
  (Sandbox). Uploads nur für erlaubte Dateitypen.
- Schutz gegen Fälschung von Anfragen (CSRF-Token) bei allen ändernden Aktionen.
- Keine externen Ressourcen, kein Tracking (automatisch prüfbar mit `php bin/check-external.php`).

**Datensparsamkeit**
- Keine Schülerkonten; Abstimmungen anonym; keine IP-Adressen in der Datenbank.
- Kurze, automatisch umgesetzte Löschfristen (siehe Teil B).

**Integrität und Verfügbarkeit**
- Prepared Statements gegen SQL-Einschleusung; Ausgaben werden maskiert.
- Updates mit Sicherung der Programmdateien; Datensicherung durch den Hoster [Details].

**Organisatorisch** *[von der Schule zu ergänzen]*
- [Wer ist Admin? Vertretung?]
- [Regelmäßig: Konten ausgeschiedener Lehrkräfte löschen; Updates einspielen.]
- [Hinweise an Lehrkräfte: keine sensiblen Schülerdaten, Klassenlisten nur mit Vornamen/Kürzeln, zum
  Schuljahresende löschen; an der Tafel abmelden.]
- [2-Faktor-Schutz für das Hoster-Konto.]

---

## D. Checkliste für die Schule

- [ ] Teil A ausgefüllt, AV-Verträge mit Hoster und ggf. Mailanbieter liegen vor.
- [ ] Rechtsgrundlagen mit der bzw. dem DSB geklärt.
- [ ] Fristen festgelegt für: Konten nach Ausscheiden, Klassenlisten, Server-Protokolle des Hosters
      (Aktionsprotokoll und Protokolldateien löscht ChalkNorris selbst, siehe B 6).
- [ ] Nur die externen Inhalte aus Teil B 7 eingeschaltet, die freigegeben sind; Tabelle angepasst.
- [ ] Datenschutzerklärung (Administration → Einstellungen) passt zu diesem Verzeichnis.
- [ ] Hinweise für Lehrkräfte verteilt.
