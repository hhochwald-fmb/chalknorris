# ChalkNorris-Austauschformat (`.chalk`)

Mit „Exportieren“ in der Bibliothek entsteht eine `.chalk`-Datei. Sie lässt sich auf jedem ChalkNorris-Server
mit „Importieren“ wieder einlesen – es entsteht immer ein **neuer** Ablauf, nichts wird überschrieben.

## Aufbau

Eine `.chalk`-Datei ist ein ZIP-Archiv:

```
chalk.json          Beschreibung des Ablaufs (siehe unten)
media/<ref>.<ext>   eingebettete Bilder, PDFs, Videos, Audio (nur eigene Medien)
thumbs/<ref>.img    Vorschaubilder der Screens (optional)
```

Statt eines ZIPs kann auch **nur das JSON** importiert werden (`.json`-Datei oder in den Import-Dialog
eingefügt). So arbeitet die KI-Vorlage („Mit KI“ in der Bibliothek).

## `chalk.json`

```json
{
  "format": "chalknorris-deck",
  "version": 1,
  "deck": { "title": "…", "play_mode": "manual|auto|todo|loop", "lesson_minutes": 45, "tags": ["Optik"], "settings": {} },
  "screens": [
    {
      "ref": 17,
      "title": "Einstieg",
      "duration_sec": null,
      "transition": "none|fade",
      "background": { "type": "preset", "value": "chalkboard" },
      "content": { "theme": "light", "widgets": [ { "uid": "a1b2c3", "type": "text", "x": 4, "y": 6, "w": 40, "h": 30, "z": 1, "config": { "html": "<p>Hallo</p>" } } ] }
    }
  ],
  "media": [ { "ref": 3, "type": "image", "name": "versuch.jpg", "mime": "image/jpeg", "file": "media/3.jpg" } ]
}
```

- **Positionen** `x, y, w, h` in Prozent der 16:9-Fläche.
- **Hintergründe**: `preset`, `gradient`, `color` (`#rrggbb`), `image` (`mediaId`) oder `abstract` mit
  Muster und zwei Farben, z. B. `{ "type": "abstract", "value": "waves", "c1": "#4facfe", "c2": "#1e3c72" }`
  (Muster: waves, hills, blobs, aurora, bokeh, lowpoly, stripes, circles, topo, halftone, shapes, linear, radial).
- **Verweise auf Medien**: jeder Schlüssel `mediaId` (bzw. Liste `mediaIds`) in Widget-Konfigurationen und
  Hintergründen enthält die `ref` eines Eintrags aus `media`. Beim Import werden die Dateien neu angelegt und
  die Verweise umgeschrieben.
- **Verweise auf Screens** (Todo-Schritte `screenId`) enthalten die `ref` eines Screens. Fehlt `ref`, zählen
  die Screens ab 1 durch.

### Vereinfachungen für KI und Handarbeit

- `widgets` darf direkt am Screen stehen (statt `content.widgets`), `theme` ebenso.
- `uid`, `z` und Positionen dürfen fehlen; Widgets ohne Position werden in einem Raster verteilt.
- Todo-Schritte dürfen `minutes` statt `duration` (Sekunden) und `screen` (Nummer) statt `screenId` nutzen.
- Jedes Widget darf `look` haben: `{ "style": "card|flat|outline|note|chalk|clear|soft|glass|gradient|bar|top|pop|frame|paper|dots|grid|lines|shapes|arc", "color": "yellow|orange|red|pink|purple|blue|teal|green|gray|dark" }`.
  Unbekannte Werte werden beim Import verworfen.
- Text vor oder nach dem JSON und Markdown-Codeblöcke (```` ```json ````) werden ignoriert.

### Stilbeispiel für die KI

„Als KI-Stilbeispiel verwenden …“ (Menü eines Ablaufs) hängt einen eigenen Ablauf an die KI-Vorlage
(`GET /api/decks/{id}/ai-example`). Er steht schon im vereinfachten Format: Widgets direkt am Screen,
`minutes` und `screen` (Nummer ab 1) in Todo-Schritten. Entfernt werden interne IDs, Medien
(Bild-Widgets bleiben als Platzhalter, eigene Hintergrundbilder werden zu `chalkboard`),
Klassenlisten und Laufzustände; das Aussehen (`look`) bleibt erhalten. Die KI soll Aufbau und Stil übernehmen, den Inhalt aber aus dem Entwurf.

## Sicherheit beim Import

- Inhalte laufen durch dieselbe Prüfung wie im Editor (HTML-Whitelist, Größenlimits, bekannte Werte).
- Medien durchlaufen dieselben Prüfungen wie Uploads: Dateityp per `finfo` (Whitelist, kein SVG),
  maximale Größe, Speicherkontingent. Nicht erlaubte Dateien werden übersprungen.
- Aus dem Archiv werden nur die in `chalk.json` genannten Einträge gelesen – es wird nichts entpackt,
  Pfade aus dem Archiv werden nie als Dateipfade verwendet; die angegebene Größe wird beim Lesen hart begrenzt.
- Abstimmungsergebnisse, Klassenlisten und Wiedergabestände werden nicht exportiert.
