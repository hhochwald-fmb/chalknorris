# Fremdbestandteile und ihre Lizenzen

ChalkNorris selbst steht unter der **GNU Affero General Public License 3.0** (Datei [`LICENSE`](../LICENSE)).
Das Programm bringt außerdem die folgenden freien Bestandteile anderer Urheber mit. Sie liegen alle auf dem
eigenen Server (keine Verbindung zu Drittanbietern) und behalten ihre eigene Lizenz. Der vollständige
Lizenztext liegt jeweils neben den Dateien.

## Bibliotheken (`public/assets/vendor/`)

| Bestandteil | Wofür | Lizenz | Lizenztext |
|---|---|---|---|
| [KaTeX](https://katex.org) 0.19.1, © Khan Academy und Mitwirkende | Formeln | MIT | `vendor/katex/LICENSE` |
| [PDF.js](https://mozilla.github.io/pdf.js/) 6.5.438, © Mozilla und Mitwirkende | PDF-Anzeige | Apache 2.0 | `vendor/pdfjs/LICENSE`, Zusatzlizenzen in `vendor/pdfjs/wasm/` |
| [SortableJS](https://github.com/SortableJS/Sortable) 1.15.7, © Sortable-Mitwirkende | Sortieren per Ziehen | MIT | `vendor/sortable/LICENSE.txt` |
| [QR Code Generator](https://github.com/kazuhikoarase/qrcode-generator), © 2009 Kazuhiko Arase | QR-Codes | MIT | im Dateikopf von `vendor/qrcode/qrcode.mjs` |

„QR Code“ ist eine eingetragene Marke der DENSO WAVE INCORPORATED.

## Icons (`public/assets/icons/`)

| Bestandteil | Lizenz | Lizenztext |
|---|---|---|
| [Lucide](https://lucide.dev), © Lucide Icons und Mitwirkende | ISC | `icons/LICENSE-lucide.txt` |

## Sticker (`public/assets/stickers/`)

| Bestandteil | Lizenz | Lizenztext |
|---|---|---|
| [Fluent Emoji](https://github.com/microsoft/fluentui-emoji), © Microsoft Corporation | MIT | `stickers/LICENSE-fluent-emoji.txt` |
| [OpenMoji](https://openmoji.org), HfG Schwäbisch Gmünd | CC BY-SA 4.0 | `stickers/LICENSE-openmoji.txt` |
| Girlanden (Wimpelkette, Lichterkette, Schneeflocken) | eigene Zeichnungen, AGPL 3.0 wie ChalkNorris | – |

Welche Datei aus welcher Quelle stammt, steht in `stickers/LIZENZEN.txt`. Die OpenMoji-Grafiken wurden nur
umbenannt und in Größenangabe und Leerraum angepasst; sie bleiben unter CC BY-SA 4.0.

## Schriften (`public/assets/fonts/`)

Alle Schriften sind als WOFF2 eingebunden (Latin-Teilmenge). Lizenztext jeweils in `fonts/LICENSE-<name>.txt`.

| Schrift | Urheber | Lizenz |
|---|---|---|
| Andika | SIL International | SIL OFL 1.1 |
| Anton | The Anton Project Authors | SIL OFL 1.1 |
| Atkinson Hyperlegible | Braille Institute of America | SIL OFL 1.1 |
| Audiowide | Astigmatic (AOETI) | SIL OFL 1.1 |
| Bebas Neue | The Bebas Neue Project Authors | SIL OFL 1.1 |
| Bungee | The Bungee Project Authors | SIL OFL 1.1 |
| Caveat | The Caveat Project Authors | SIL OFL 1.1 |
| Comic Neue | The Comic Neue Project Authors | SIL OFL 1.1 |
| Courier Prime | The Courier Prime Project Authors | SIL OFL 1.1 |
| Creepster | Font Diner, Inc | SIL OFL 1.1 |
| Inter | The Inter Project Authors | SIL OFL 1.1 |
| Lora | The Lora Project Authors | SIL OFL 1.1 |
| Monoton | Vernon Adams | SIL OFL 1.1 |
| Orbitron | The Orbitron Project Authors | SIL OFL 1.1 |
| Pacifico | The Pacifico Project Authors | SIL OFL 1.1 |
| Permanent Marker | Font Diner | Apache 2.0 |
| Press Start 2P | The Press Start 2P Project Authors | SIL OFL 1.1 |
| Special Elite | Astigmatic (AOETI) | Apache 2.0 |
| UnifrakturMaguntia | j. 'mach' wust | SIL OFL 1.1 |

Die KaTeX-Formelschriften in `vendor/katex/fonts/` gehören zu KaTeX (MIT, siehe oben).
