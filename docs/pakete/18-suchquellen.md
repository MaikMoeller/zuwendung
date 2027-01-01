# Paket 18: EU und Stiftungssuche

## Ziel

Die Suche deckt alle vorgesehenen Ebenen ab und hält sich an die Nutzungsbedingungen jeder Quelle.

## Vorgaben

- V-56: Der Export liefert auch Programme der EU, der Suchauftrag führt sie mit eigenem Rhythmus.
- V-57: `stiftungssuche.de` wird wie DSEE und Reflecta nie automatisch abgerufen, auch nicht über eine Weiterleitung.

## Was es schon gibt

`skills/foerdersuche/scripts/export.ts` liest bisher nur Bund und Land. Die Sperrliste steht in
`packages/foerderung/src/search.ts` und `skills/foerdersuche/scripts/network.ts`.

## Umfang

- Zuerst am aktuellen Export prüfen, wie EU-Programme dort abgelegt sind. Danach Filter, Suchauftrag und Skill ergänzen.
- Stiftungssuche in beide Sperrlisten aufnehmen und im Skill nennen.

## Nicht in diesem Paket

Neue Quellen neben Export, Quellenliste und Websuche.

## Prüfung

Zuerst fehlschlagende Tests für EU-Programme im Export, den Rhythmus und die Sperre der Adresse. Dazu `bun run check`.
