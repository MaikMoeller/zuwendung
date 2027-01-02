# Paket 16: Arbeits-Skills

## Ziel

Prüfen, Testen und Eingrenzen von Fehlern laufen bei jedem Agenten gleich ab.

## Vorgaben

- V-19: Eigene Skills ersetzen die der Werkbank. `AGENTS.md` verweist auf einen festen Stand, jeder Skill nennt sein Vorbild.
- V-21: Die CI prüft Titel und Issue-Bezug eines Pull Requests, oder der Maintainer verzichtet darauf.

## Entscheidungen des Maintainers (01.01.2027)

- Aus der Werkbank wird nichts kopiert, weil sie keine Lizenz hat. Nach einer Lizenz wird nicht gefragt. Die Skills sind
  selbst geschrieben und nennen die Werkbank als Vorbild.
- Es gibt zwei Skills, `paket-pruefen` und `fehler-eingrenzen`. Sie liegen in `grundlagen`, weil sie für jedes Projekt
  gelten.
- Auf die Prüfung von Titel und Issue-Bezug in der CI wird verzichtet.

## Was es schon gibt

| Skill der [Werkbank](https://github.com/Speicherstadt/werkbank) | Entscheidung |
|---|---|
| `beitrag-pruefen`, `tdd-review`, `sicherheit-pruefen` | zusammen als eigener Skill `paket-pruefen` |
| `fehler-eingrenzen` | eigener Skill mit demselben Namen |
| `design-pruefen` | kein eigener Skill, `DESIGN.md`, axe und ein Abschnitt in `paket-pruefen` reichen |
| `vorhaben-klaeren` | nicht nötig, offene Entscheidungen klärt der Hauptchat vor jedem Paket mit dem Maintainer |

## Umfang

- Beide Skills kommen mit einem eigenen Pull Request nach `grundlagen`. Danach gibt es dort die Version `v1.1.0`.
- `AGENTS.md` verweist auf die Skills in dieser Version.

## Nicht in diesem Paket

- Board, `/übernehmen` und das Schließen von Issues. Sie sind für ein Team gebaut.
- Die Prüfung aus `grundlagen` auf `v1.1.0` anheben. Sie ändert sich nicht, den neuen Stand schlägt Renovate vor.

## Prüfung

Jeder Skill wird an einem echten Paket einmal benutzt. Die Prüfung aus `grundlagen` und `bun run check` sind grün.
