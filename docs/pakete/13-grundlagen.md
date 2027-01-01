# Paket 13: Anschluss an die Grundlagen

## Ziel

Jede Vorgabe steht mit ihrem Stand in `docs/uebernahme.md`, und die CI prüft das. So fällt auf, wenn eine Vorgabe in einem
Auftrag fehlt. In Paket 1 waren Tailwind und TanStack Query unbemerkt weggefallen.

## Vorgaben

- A-03: `.github/workflows/grundlagen.yml` prüft Übernahmeliste, feste Versionen und Pull Request.
- A-04: Renovate nutzt das Preset aus `grundlagen` mit fester Version, die eigenen Regeln für Bun bleiben.
- A-05: `docs/mitwirken.md` beschreibt Ablauf und Pull-Request-Regeln.
- A-06: `SECURITY.md` nennt den Meldeweg.

## Was es schon gibt

Prüfung, Preset und Vorlagen aus [grundlagen v1.0.0](https://github.com/MaikMoeller/grundlagen/tree/v1.0.0). Die Vorlagen
der Werkbank haben keine Lizenz und werden nicht kopiert.

## Umfang

- Fehlende Dateien aus der Vorlage übernehmen, vorhandene nur ergänzen.
- Jeden Punkt am Code prüfen und als übernommen, offen oder abweichend eintragen.
- Offene Punkte bekommen ein Paket: 10, 11, 14, 15 und 16.
- Prüfer bekommen ab jetzt auch Projektnotiz und Übernahmeliste.

## Nicht in diesem Paket

Änderungen am Programm. Die Lücken schließen die genannten Pakete.

## Prüfung

Die Prüfung aus `grundlagen`, `bun run check` und die CI sind grün. Ein Prüfer vergleicht die Liste mit der Projektnotiz.
