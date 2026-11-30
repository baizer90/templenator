# Templenator

Templenator zerlegt ein Foto in mehrere Sprühschablonen (Stencils) für Streetart und Kunst. Alles läuft lokal im Browser: Es wird kein Bild hochgeladen.

**Stand:** Prototyp 2, Testversion. Online: https://baizer90.github.io/templenator/

## Was die App kann

- Foto laden (auswählen oder hineinziehen) und zuschneiden
- Helligkeit, Kontrast und Glätten einstellen
- 2 bis 5 Tonstufen, Grenzen automatisch oder per Schieberegler
- Kleine Flecken entfernen, damit sich alles schneiden lässt
- Stege automatisch setzen, bevorzugt dort, wo die nächste Schablone ohnehin dunkler sprüht
- PDF in echter Größe, gekachelt auf A4 oder A3, mit Überlappung, Passermarken, Blattnamen und 50-mm-Prüfbalken
- SVG in echter Größe (mm) für Schneideplotter und Laser, PNG zum schnellen Ansehen
- Rechnet im Hintergrund (Web Worker), am Handy mit kleinerer Arbeitsauflösung
- Voreinstellungen für Porträt, Logo & Schrift; Tonwerte automatisch strecken
- Offline nutzbar und als App installierbar (Service Worker, Web-App-Manifest)
- Galerie mit Werken aus der Community

## Galerie pflegen

Bild nach `public/galerie/` legen und in `public/galerie/werke.json` eintragen:

```json
[{ "bild": "galerie/mein-werk.jpg", "titel": "Oma", "von": "@kuenstlername", "ort": "Bonn, Hall of Fame", "ebenen": 3 }]
```

Nur mit schriftlichem Einverständnis der Einsenderin oder des Einsenders veröffentlichen.

## So sprühst du

1. Ganze Fläche im hellsten Ton sprühen.
2. Schablone 1 auflegen, an den Passermarken ausrichten, nächsten Ton sprühen.
3. Mit jeder weiteren Schablone dunkler werden. Die letzte Schablone ist der dunkelste Ton.

## Für Entwickler

```bash
npm install
npm run dev     # lokale Vorschau
npm test        # Tests
npm run build   # fertige Seite in dist/
```

Die Bildverarbeitung steckt in `src/core/` (Ebenen, Stege, Vektorisierung, PDF) (ohne Browser-Abhängigkeiten, getestet in `tests/`). Jeder Push auf `main` wird automatisch auf GitHub Pages veröffentlicht.

## Lizenz

GPL-3.0-or-later, siehe [LICENSE](LICENSE). Verwendet [pdf-lib](https://github.com/Hopding/pdf-lib) (MIT) und die Schrift Space Grotesk (SIL Open Font License, lokal eingebunden).
