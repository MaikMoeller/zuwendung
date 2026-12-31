# Paket 1: Grundgerüst

## Ziel

Eine startbare App im Aufbau von Soll, in der sich drei Personen eines Vereins anmelden können, mit dem Datenmodell für
Treffer und Akten und grünen Prüfungen. Noch keine Fachoberfläche außer einer leeren Startseite.

## Umfang

- Bun-Workspaces `apps/server`, `apps/web`, `packages/foerderung`; Versionen wie in Soll, `bun.lock` eingecheckt.
- Server: Hono, SQLite mit Drizzle und erzeugten Migrationen, Umgebungsvariablen `ZUWENDUNG_*` mit Zod geprüft,
  `/health`, Auslieferung der Web-App, Sicherheits-Header. Port 8210, Entwicklung 18210 und 5187, E2E 28210 und 5188.
- Anmeldung mit Better Auth, Passkey und Bausteinen `auth-baseline` und `auth-security`. Genau ein Verein je Instanz.
  Das erste Konto richtet den Verein ein, danach ist die Registrierung immer zu. Weitere Personen kommen nur per
  Einladungslink (befristet, einmal gültig, nur als Hash gespeichert). Eine Rolle: Vorstand, alle mit gleichen Rechten.
  Den letzten Zugang kann niemand entfernen.
- Tabellen: Treffer (Name, Geber, Art, Quelle-URL, geprüft am, Frist, Höhe in Cent, Begründung, Status, Ablehnungsgrund),
  Akte (aus Treffer oder von Hand, Status), Protokoll (wer, wann, was; nur anfügen, durch Trigger gesichert).
  Frist und Höhe kennen „unklar“ als eigenen Zustand, nicht nur null.
- `packages/foerderung`: Statusübergänge für Treffer und Akte als reine Funktionen, mit Tests.
- Web: Einrichtung, Anmeldung, Einladung annehmen, Personen verwalten, Startseite, Rechtliches mit Herkunftshinweis auf
  Soll und Link zum Quelltext. Hell und dunkel, Handy und Desktop, `DESIGN.md` kurz.
- CI wie Soll, passend verkleinert: typecheck, lint, Checks von `firsttris/workflows#v1`, Tests, Build, ein E2E-Job,
  `bun audit`. Containerfile mit Smoke-Test. Renovate mit dem Preset von firsttris. Release-Workflow noch nicht.
- `docs/entwicklung.md`: Befehle und Aufbau, kurz.

## Nicht in diesem Paket

MCP, Mailversand, Fristen, Dateien, Import, Fachseiten für Treffer und Akten, Serverbetrieb.

## Abnahme

- `bun run check` und `bun run e2e` sind grün, nichts übersprungen.
- E2E: Verein einrichten, zwei Personen einladen, beide melden sich an; zweite Registrierung wird abgewiesen;
  verbrauchter und abgelaufener Einladungslink werden abgewiesen; axe ohne Befund auf jeder Seite.
- Tests belegen: Protokoll lässt sich nicht ändern oder löschen, ungültige Statusübergänge werden abgewiesen, ohne
  Sitzung antwortet jede API-Route außer Anmeldung, Einrichtung, Einladung und `/health` mit 401.
- Kein übrig gebliebener Fachcode aus Soll (Arbeitszeit, DATEV, Terminal, Import).
