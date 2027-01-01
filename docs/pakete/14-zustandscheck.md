# Paket 14: Zustandscheck

## Ziel

Der Server meldet nicht nur, dass er antwortet, sondern auch, ob die Datenbank benutzbar ist. Heute antwortet `/health`
immer mit `ok`.

## Vorgaben

- B-02: `/livez` antwortet, solange der Prozess läuft. `/readyz` meldet 503, wenn die Datenbank nicht lesbar ist.

## Was es schon gibt

`@speicherstadt/operations` mit `createHealth`, AGPL-3.0-only, passt zum Lizenzweg. Einbinden wie die anderen Bausteine als
Paket aus dem Release mit fester Version. Kopie der Datenbank und Backup-Status daraus werden nicht gebraucht, Paket 9 sichert
mit kurzem Stopp.

## Umfang

- `/livez` und `/readyz` mit dem Baustein. `/health` bleibt als Name für bestehende Aufrufe und antwortet wie `/readyz`.
- Der Befehl `zuwendung health` im Image fragt die Bereitschaft ab.
- Die Antwort nennt nur Namen und Zustand der Prüfungen, keine Fehlertexte.
- `docs/betrieb.md` beschreibt die Adressen.

## Nicht in diesem Paket

Änderungen am Server, Mail und Kalender als Teil der Bereitschaft.

## Prüfung

Der bestehende Test zu `/health` wird an die neue Antwort angepasst. Zuerst fehlschlagende Tests: Datenbank nicht lesbar ergibt 503 bei `/readyz` und 200 bei `/livez`, kein Fehlertext in der
Antwort. Dazu `bun run check`, `image-test.sh` und `restore-test.sh`.
