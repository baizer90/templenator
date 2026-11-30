# Templenator

Templenator zerlegt ein Foto in mehrere Sprühschablonen (Stencils) für Streetart und Kunst. Alles läuft lokal im Browser: Es wird kein Bild hochgeladen.

**Stand:** Prototyp 1, nur zum Testen.

## Was Prototyp 1 kann

- Foto laden (auswählen oder hineinziehen)
- Helligkeit, Kontrast und Glätten einstellen
- 2 bis 5 Tonstufen, Grenzen automatisch oder per Schieberegler
- Kleine Flecken entfernen, damit sich alles schneiden lässt
- Inseln erkennen und rot markieren (Teile, die beim Ausschneiden herausfallen würden)
- Jede Schablone als PNG mit Passermarken herunterladen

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

Die Bildverarbeitung steckt in `src/core/stencil.ts` (ohne Browser-Abhängigkeiten, getestet in `tests/`). Jeder Push auf `main` wird automatisch auf GitHub Pages veröffentlicht.

## Lizenz

GPL-3.0-or-later, siehe [LICENSE](LICENSE).
