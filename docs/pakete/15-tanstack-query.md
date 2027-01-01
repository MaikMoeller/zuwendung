# Paket 15: Daten laden mit TanStack Query

## Ziel

Zwischenspeicher, Neuladen und Fehler beim Laden sind an einer Stelle geregelt. Heute hat fast jeder Bereich der Oberfläche
eine eigene `load.ts`.

## Vorgaben

- T-02: Alle Abfragen der Oberfläche laufen über TanStack Query, eigene Ladefunktionen mit Zwischenspeicher gibt es nicht mehr.

## Was es schon gibt

`@tanstack/solid-query`. Solid 2 braucht die Reihe 6, die stabile Reihe 5 verlangt Solid 1. Soll nutzt die Reihe 6 schon,
dort zuerst nachsehen. Eine Version fest eintragen.

## Umfang

- Beginnt nach Paket 11, damit nicht zwei Branches dieselben Seiten umbauen. Die Reihenfolge mit Paket 12 wird vorher
  festgelegt.
- Zuerst ein Bereich als Muster, dann Bereich für Bereich, jeder für sich lauffähig.
- Nach dem Speichern werden die betroffenen Abfragen neu geladen. Ungespeicherte Eingaben bleiben dabei stehen.
- Nach dem Abmelden ist der Zwischenspeicher leer.

## Nicht in diesem Paket

Neue API-Wege, Zwischenspeicher über einen Neustart hinaus, Änderungen am Aussehen.

## Prüfung

`bun run check` und `bun run e2e` ohne abgeschwächte Tests. Neue Tests: gleichzeitige Änderung mit veralteter Version,
Abmelden und Anmelden mit anderer Person, Fehler beim Laden mit erneutem Versuch.
