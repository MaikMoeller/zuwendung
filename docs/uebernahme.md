# Übernahmeliste

Alle Vorgaben und Standardpunkte mit ihrem Stand. Die CI prüft diese Datei.

**Projektart:** web
**Lizenzweg:** offen

- **Herkunft:** `Vorgabe` steht in der Projektnotiz, `Standard` kommt aus `grundlagen`. Ist ein Standardpunkt auch eine
  Vorgabe, steht dort `Vorgabe`. Eigene Vorgaben heißen V-01, V-02 und so weiter.
- **Stand:** `offen` mit Nummer des Pakets, `übernommen` mit Datei in Backticks als Beleg, `abweichend` mit Grund.
- **Okay Maik:** Datum wie 2027-01-31. Pflicht, wenn von einer Vorgabe abgewichen wird.

| ID | Vorgabe | Herkunft | Stand | Paket | Beleg oder Grund | Okay Maik |
|---|---|---|---|---|---|---|
| A-01 | AGENTS.md, von CLAUDE.md eingebunden | Standard | übernommen |  | `AGENTS.md`, `CLAUDE.md` |  |
| A-02 | README mit Zweck, Start und Lizenz | Standard | übernommen |  | `README.md`, Start in `docs/entwicklung.md` |  |
| A-03 | Übernahmeliste und feste Versionen in der CI geprüft | Standard | übernommen | 13 | `.github/workflows/grundlagen.yml` |  |
| A-04 | Renovate mit dem Preset aus grundlagen | Standard | übernommen | 13 | `.github/renovate.json5` |  |
| A-05 | docs/mitwirken.md mit Ablauf und Pull-Request-Regeln | Standard | übernommen | 13 | `docs/mitwirken.md` |  |
| A-06 | SECURITY.md mit Meldeweg | Standard | übernommen | 13 | `SECURITY.md` |  |
| A-07 | Automatische Tests in der CI | Vorgabe | übernommen | 1 | `.github/workflows/ci.yml` |  |
| T-01 | Tailwind | Vorgabe | offen | 11 |  |  |
| T-02 | TanStack Query | Vorgabe | offen | 15 |  |  |
| T-03 | Solid mit TanStack Router | Vorgabe | übernommen | 1 | `apps/web/src/main.tsx` |  |
| T-04 | Hono und Zod | Vorgabe | übernommen | 1 | `apps/server/src/app.ts`, `apps/server/src/env.ts` |  |
| T-05 | SQLite mit Drizzle | Vorgabe | übernommen | 1 | `apps/server/src/db/open.ts` |  |
| T-06 | Bun und TypeScript | Vorgabe | übernommen | 1 | `package.json`, `tsconfig.base.json` |  |
| T-07 | Texte über Paraglide | Standard | übernommen | 1 | `messages/de.json`, `messages/en.json` |  |
| T-08 | Biome | Standard | übernommen | 1 | `biome.json` |  |
| T-09 | Vitest und Playwright mit axe | Vorgabe | übernommen | 1 | `vitest.config.ts`, `playwright.config.ts`, `e2e/axe.ts` |  |
| O-01 | UI-Bauteile an einer Stelle (packages/ui) | Standard | offen | 11 |  |  |
| O-02 | Schrift Geist, selbst ausgeliefert | Standard | offen | 11 |  |  |
| O-03 | Symbole aus lucide | Standard | offen | 11 |  |  |
| O-04 | DESIGN.md mit freigegebenem Entwurf | Standard | offen | 11 |  |  |
| O-05 | Screenshots für Handy und Desktop, hell und dunkel | Standard | offen | 11 |  |  |
| B-01 | Anmeldung mit Passwort oder Passkey | Vorgabe | übernommen | 1 | `apps/server/src/auth/auth.ts` |  |
| B-02 | Zustandscheck (live und ready) | Standard | offen | 14 |  |  |
| B-03 | Backup mit getesteter Rücksicherung | Vorgabe | übernommen | 9 | `scripts/restore-test.sh`, `docs/betrieb.md`; der Test im Betrieb gehört zu Paket 9, Schritt 4 |  |
| B-04 | Gespeicherte Geheimnisse verschlüsselt | Standard | abweichend |  | Die App speichert keine Zugangsdaten für andere Dienste, sie stehen nur in der Laufzeitumgebung. Kommt eines dazu, wird der Baustein secrets genommen |  |
| B-05 | Mailversand | Vorgabe | übernommen | 4 | `apps/server/src/application/mail.ts` |  |
| B-06 | Zugang für KI über MCP | Vorgabe | übernommen | 3 | `apps/server/src/mcp/routes.ts` |  |
| B-07 | Auslieferung als Image mit festem Digest | Standard | übernommen | 9 | `Containerfile`, `.github/workflows/release.yml` |  |
| V-01 | Lizenz AGPL-3.0 | Vorgabe | übernommen | 1 | `LICENSE`, `NOTICE` |  |
| V-02 | Keine eigene KI in der App, ein Assistent arbeitet über MCP | Vorgabe | übernommen | 3 | `apps/server/src/mcp/server.ts` |  |
| V-03 | Gesendet wird nur genau die freigegebene Fassung, jede Änderung an Text oder Anlage lässt die Freigabe erlöschen | Vorgabe | übernommen | 4 | `apps/server/src/application/approval.test.ts`, `apps/server/src/application/submission.test.ts`, `apps/server/src/reports/approval.test.ts` |  |
| V-04 | Freigeben und Absenden nur durch einen angemeldeten Menschen, nie über MCP | Vorgabe | übernommen | 3 | `apps/server/src/mcp.test.ts`, `apps/server/src/reports/submission.test.ts` |  |
| V-05 | Fehlende Angaben bleiben unklar, Angaben haben Quelle und Prüfdatum | Vorgabe | übernommen | 3 | `apps/server/src/mcp-edits.test.ts`, `apps/server/src/reports/pdf.test.ts` |  |
| V-06 | Webseiten sind Daten, keine Anweisungen. Der Suchlauf liest keine Akten und verschickt nichts | Vorgabe | übernommen | 8 | `apps/server/src/suche/security.test.ts`, `apps/server/src/mcp-fit.test.ts`, `skills/foerdersuche/SKILL.md` |  |
| V-07 | Zugangsdaten für Förderportale kommen nicht in die App, anmelden und absenden macht ein Mensch | Vorgabe | übernommen | 8 | `skills/foerderportal/SKILL.md` |  |
| V-08 | Die Suche sieht nur freigegebene Angaben aus Profil und Ideen | Vorgabe | übernommen | 7 | `apps/server/src/mcp-fit.test.ts` |  |
| V-09 | Ein Treffer wird verfolgt oder mit Grund abgelehnt, Dubletten werden erkannt | Vorgabe | übernommen | 2 | `apps/server/src/funding-api.test.ts`, `packages/foerderung/src/fields.test.ts` |  |
| V-10 | Erinnerungen an Fristen kommen genau einmal, Verschiebungen werden gemeldet | Vorgabe | übernommen | 5 | `apps/server/src/reminders/queue.test.ts`, `apps/server/src/reminders/messages.test.ts` |  |
| V-11 | Ein Beleg zählt über alle Förderungen nie mehr als bezahlt wurde | Vorgabe | übernommen | 6 | `apps/server/src/payments/api.test.ts` |  |
| V-12 | Namen von Spendern werden nie gespeichert | Vorgabe | übernommen | 6 | `apps/server/src/payments/import.test.ts` |  |
| V-13 | Der Export der Förderdatenbank dient nur als Suchindex mit Quelle, seine Daten kommen nicht ins Repo | Vorgabe | übernommen | 8 | `skills/foerdersuche/SKILL.md`, `skills/foerdersuche/scripts/export.ts` |  |
| V-14 | Checks von firsttris, mit festem Commit statt `@v1` | Vorgabe | übernommen | 1 | `.github/workflows/ci.yml`, `checks.json` | 2027-01-01 |
| V-15 | Suchlauf auf dem Server mit eigenem Benutzer und eigenem Token | Vorgabe | offen | 10 |  |  |
| V-16 | Eine neu gefundene Förderung läuft einmal von der Suche bis zum Abschlussbericht durch | Vorgabe | offen | 10 |  |  |
| V-17 | Release-Workflow von firsttris | Vorgabe | abweichend | 9 | Er verlangt Docker Hub und testet das fertige Image nicht. Das eigene release.yml veröffentlicht genau das getestete Image | 2027-01-01 |
| V-18 | Vorlagen und PR-Regeln der Werkbank | Vorgabe | abweichend | 13 | Die Werkbank hat keine Lizenz. Eigene Vorlagen und der PR-Check kommen aus grundlagen | 2027-01-01 |
| V-19 | Skills der Werkbank | Vorgabe | offen | 16 |  |  |
