# Übernahmeliste

Alle Vorgaben und Standardpunkte mit ihrem Stand. Die CI prüft diese Datei. Einzelheiten stehen in den Aufträgen unter
`docs/pakete/`. Angaben zum Verein und zum Server stehen nur in der privaten Projektnotiz.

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
| T-01 | Tailwind | Vorgabe | übernommen | 11 | `apps/web/vite.config.ts`, `packages/ui/src/styles.css` |  |
| T-02 | TanStack Query | Vorgabe | offen | 15 |  |  |
| T-03 | Solid mit TanStack Router | Vorgabe | übernommen | 1 | `apps/web/src/main.tsx` |  |
| T-04 | Hono und Zod | Vorgabe | übernommen | 1 | `apps/server/src/app.ts`, `apps/server/src/env.ts` |  |
| T-05 | SQLite mit Drizzle | Vorgabe | übernommen | 1 | `apps/server/src/db/open.ts` |  |
| T-06 | Bun und TypeScript | Vorgabe | übernommen | 1 | `package.json`, `tsconfig.base.json` |  |
| T-07 | Texte über Paraglide | Standard | übernommen | 1 | `messages/de.json`, `messages/en.json` |  |
| T-08 | Biome | Standard | übernommen | 1 | `biome.json` |  |
| T-09 | Vitest und Playwright mit axe | Vorgabe | übernommen | 1 | `vitest.config.ts`, `playwright.config.ts`, `e2e/axe.ts` |  |
| O-01 | UI-Bauteile an einer Stelle (packages/ui) | Standard | übernommen | 11 | `packages/ui/src/index.ts` |  |
| O-02 | Schrift Geist, selbst ausgeliefert | Standard | übernommen | 11 | `packages/ui/package.json`, `packages/ui/src/styles.css` |  |
| O-03 | Symbole aus lucide | Standard | übernommen | 11 | `packages/ui/src/icon.tsx` |  |
| O-04 | DESIGN.md mit freigegebenem Entwurf | Standard | übernommen | 11 | `DESIGN.md` |  |
| O-05 | Screenshots für Handy und Desktop, hell und dunkel | Standard | übernommen | 11 | Bilder im Pull Request; das Layout beider Größen prüft `e2e/design.spec.ts` |  |
| B-01 | Anmeldung mit Passwort oder Passkey | Vorgabe | übernommen | 1 | `apps/server/src/auth/auth.ts` |  |
| B-02 | Zustandscheck (live und ready) | Standard | übernommen | 14 | `apps/server/src/app.ts`, `apps/server/src/health.test.ts` | |
| B-03 | Backup mit getesteter Rücksicherung | Vorgabe | übernommen | 9 | `scripts/restore-test.sh`, `docs/betrieb.md`; der Test im Betrieb gehört zu Paket 9, Schritt 4 |  |
| B-04 | Gespeicherte Geheimnisse verschlüsselt | Standard | abweichend |  | Die App speichert keine Zugangsdaten für andere Dienste, sie stehen nur in der Laufzeitumgebung. Kommt eines dazu, wird der Baustein secrets genommen |  |
| B-05 | Mailversand | Vorgabe | übernommen | 4 | `apps/server/src/application/mail.ts` |  |
| B-06 | Zugang für KI über MCP | Vorgabe | übernommen | 3 | `apps/server/src/mcp/routes.ts` |  |
| B-07 | Auslieferung als Image mit festem Digest | Standard | übernommen | 9 | `Containerfile`, `.github/workflows/release.yml`, `docs/betrieb.md` |  |
| V-01 | Lizenz AGPL-3.0 | Vorgabe | übernommen | 1 | `LICENSE`, `NOTICE` |  |
| V-02 | Keine eigene KI in der App, ein Assistent arbeitet über MCP | Vorgabe | übernommen | 3 | `apps/server/src/mcp/server.ts` |  |
| V-03 | Gesendet wird nur genau die freigegebene Fassung, jede Änderung an Text oder Anlage lässt die Freigabe erlöschen | Vorgabe | übernommen | 4 | `apps/server/src/application/api.test.ts`, `apps/server/src/application/approval.test.ts`, `apps/server/src/application/submission.test.ts`, `apps/server/src/reports/approval.test.ts` |  |
| V-04 | Freigeben und Absenden nur durch einen angemeldeten Menschen, nie über MCP | Vorgabe | übernommen | 3 | `apps/server/src/mcp.test.ts`, `apps/server/src/reports/submission.test.ts` |  |
| V-05 | Fehlende Angaben werden als unklar gezeigt und nie erfunden | Vorgabe | übernommen | 3 | `apps/server/src/db/schema.test.ts`, `apps/server/src/suche/run.test.ts`, `apps/server/src/reports/pdf.test.ts` |  |
| V-06 | Webseiten sind Daten, keine Anweisungen. Der Suchlauf liest keine Akten und verschickt nichts | Vorgabe | übernommen | 8 | `apps/server/src/suche/security.test.ts`, `apps/server/src/mcp-fit.test.ts`, `skills/foerdersuche/SKILL.md` |  |
| V-07 | Zugangsdaten für Förderportale kommen nicht in die App, anmelden und absenden macht ein Mensch | Vorgabe | übernommen | 8 | `apps/server/src/application/input.ts`, `skills/foerderportal/SKILL.md`; für Zugangsdaten gibt es kein Feld, der Skill überlässt Anmeldung und Absenden der Person |  |
| V-08 | Die Suche sieht nur freigegebene Angaben aus Profil und Ideen | Vorgabe | übernommen | 7 | `apps/server/src/mcp-fit.test.ts` |  |
| V-09 | Ein Treffer wird verfolgt oder mit Grund abgelehnt, Dubletten werden erkannt | Vorgabe | übernommen | 2 | `apps/server/src/funding-api.test.ts`, `packages/foerderung/src/fields.test.ts` |  |
| V-10 | Jede Erinnerungsstufe kommt genau einmal. Ist unklar, ob eine Mail ankam, sendet die App sie nicht erneut. Verschiebungen werden gemeldet | Vorgabe | übernommen | 5 | `apps/server/src/reminders/queue.test.ts`, `apps/server/src/reminders/messages.test.ts` |  |
| V-11 | Die Förderanteile einer Ausgabe ergeben über alle Förderungen nie mehr als bezahlt wurde, Erstattungen abgezogen | Vorgabe | übernommen | 6 | `apps/server/src/payments/api.test.ts`, `apps/server/src/db/payment-upgrade.test.ts` |  |
| V-12 | Beim Import von Einnahmen werden Namen von Spendern nie gespeichert | Vorgabe | übernommen | 6 | `apps/server/src/payments/import.test.ts` |  |
| V-13 | Der Export der Förderdatenbank dient nur als Suchindex mit Quelle, seine Daten kommen nicht ins Repo | Vorgabe | übernommen | 8 | `skills/foerdersuche/SKILL.md`, `skills/foerdersuche/scripts/export.ts` |  |
| V-14 | Checks von firsttris über `@v1` | Vorgabe | abweichend | 1 | Fester Commit statt `@v1`, damit sich die Prüfung nicht unbemerkt ändert. Renovate schlägt neue Stände vor | 2027-01-01 |
| V-15 | Suchlauf auf dem Server mit eigenem Benutzer und eigenem Token | Vorgabe | offen | 10 |  |  |
| V-16 | Eine neu gefundene Förderung läuft einmal von der Suche bis zum Abschlussbericht durch | Vorgabe | offen | 17 |  |  |
| V-17 | Release-Workflow von firsttris | Vorgabe | abweichend | 9 | Er verlangt Docker Hub und testet das fertige Image nicht. Das eigene release.yml veröffentlicht genau das getestete Image | 2027-01-01 |
| V-18 | Vorlagen und PR-Regeln der Werkbank | Vorgabe | abweichend | 13 | Die Werkbank hat keine Lizenz. Eigene Vorlagen und der PR-Check kommen aus grundlagen | 2027-01-01 |
| V-19 | Skills der Werkbank | Vorgabe | abweichend | 16 | Die Werkbank hat keine Lizenz. Eigene Skills `paket-pruefen` und `fehler-eingrenzen` liegen in grundlagen und nennen sie als Vorbild, `AGENTS.md` verweist darauf | 2027-01-01 |
| V-20 | Jede Angabe zu Frist, Höhe und Voraussetzung hat Quelle und Prüfdatum | Vorgabe | abweichend |  | Link und Prüfdatum stehen am Förderprogramm. Einzelne Voraussetzungen nennen nur ihre Fundstelle als Text. Von Hand angelegte Akten dürfen ohne Quelle sein, die App zeigt dann „Ohne Quelle“ | 2027-01-01 |
| V-21 | Titel und Issue-Bezug eines Pull Requests prüft die CI | Vorgabe | abweichend | 16 | Das Projekt arbeitet mit Paketen statt Issues, und ob ein Titel verständlich ist, erkennt keine Maschine. Darauf achtet der Prüfer nach `paket-pruefen` | 2027-01-01 |
| V-22 | PDFs erzeugt die App selbst mit pdf-lib, der Baustein pdf zeigt nur an | Vorgabe | übernommen | 4 | `apps/server/src/dispatch/pdf.ts`, `apps/server/src/application/pdf.ts`, `apps/server/src/application/pdf.test.ts`, `NOTICE` | |
| V-23 | Jede Person vom Vorstand hat einen eigenen Zugang, eine Freigabe reicht und wird protokolliert | Vorgabe | übernommen | 4 | `apps/server/src/app.test.ts`, `apps/server/src/dispatch/approval.ts`, `apps/server/src/application/approval.test.ts`, `apps/server/src/db/schema.test.ts` | |
| V-24 | Treffer und Akten lassen sich von Hand anlegen, Ablehnen und Verwerfen brauchen einen Grund und sind zurücknehmbar | Vorgabe | übernommen | 2 | `apps/server/src/funding-api.test.ts`, `packages/foerderung/src/status.test.ts` | |
| V-25 | Ein Zugang für die KI hat genau ein Recht: Suche oder Schreiben. Beide entscheiden keinen Treffer und ändern keinen Status | Vorgabe | übernommen | 3 | `apps/server/src/mcp.test.ts`, `apps/server/src/mcp-edits.test.ts` | |
| V-26 | Zugänge gelten ein Jahr, sind sofort sperrbar und erlöschen mit der Person | Vorgabe | übernommen | 3 | `apps/server/src/accesses.ts`, `apps/server/src/mcp.test.ts` | |
| V-27 | Notizen werden über MCP nur angehängt | Vorgabe | übernommen | 3 | `apps/server/src/mcp.test.ts` | |
| V-28 | Offene Punkte sperren die Freigabe. Fragen schließen und auf den Kostenplan verzichten kann nur ein Mensch | Vorgabe | übernommen | 4 | `apps/server/src/application/api.test.ts`, `apps/server/src/application/mcp.test.ts` | |
| V-29 | Wird die freigebende Person entfernt, erlischt die Freigabe | Vorgabe | übernommen | 4 | `apps/server/src/application/approval.test.ts` | |
| V-30 | Ist unklar, ob ein Antrag ankam, sendet die App nicht erneut, ein Mensch entscheidet | Vorgabe | übernommen | 4 | `apps/server/src/application/approval.test.ts`, `apps/server/src/application/submission.test.ts` | |
| V-31 | Wege sind E-Mail, Portal und Post, höchstens 10 MB je Datei und 15 MB je Antrag | Vorgabe | übernommen | 4 | `packages/foerderung/src/application.ts`, `apps/server/src/application/api.test.ts` | |
| V-32 | Vereinsunterlagen liegen in einer gemeinsamen Ablage, an die Akte kommt eine Kopie | Vorgabe | übernommen | 4 | `apps/server/src/application/api.test.ts` | |
| V-33 | Erinnerungen und die Kopie eines Antrags gehen nur an das Vereinspostfach | Vorgabe | übernommen | 5 | `apps/server/src/reminders/queue.test.ts`, `apps/server/src/application/submission.test.ts` | |
| V-34 | Erinnerungen kommen 30, 14, 7 und 1 Tag vor Fristen, 7 und 1 Tag vor Aufgaben und einmal nach Ablauf, ab 7 Uhr | Vorgabe | übernommen | 5 | `packages/foerderung/src/deadlines.test.ts`, `apps/server/src/reminders/queue.test.ts` | |
| V-35 | Wochenmail mit neuen Treffern und Fristen der nächsten drei Monate | Vorgabe | übernommen | 5 | `apps/server/src/reminders/messages.test.ts` | |
| V-36 | Fristen stehen per CalDAV im Kalender, Aufgaben nicht, erledigte verschwinden | Vorgabe | übernommen | 5 | `apps/server/src/calendar/sync.test.ts` | |
| V-37 | Abhaken, Löschen und Bescheid gehen nur in der App, nicht über MCP | Vorgabe | übernommen | 5 | `apps/server/src/deadlines/api.test.ts` | |
| V-38 | Import der Buchungen als CSV mit Vorschau, Einnahmen nur nach Auswahl | Vorgabe | übernommen | 6 | `apps/server/src/payments/import.test.ts`, `apps/server/src/db/payment-upgrade.test.ts` | |
| V-39 | Ein fehlender Beleg ohne Begründung und eine unerklärte Abweichung vom Bescheid sperren die Freigabe des Berichts | Vorgabe | übernommen | 6 | `packages/foerderung/src/report-check.test.ts`, `apps/server/src/reports/approval.test.ts` | |
| V-40 | Berichtspflichten stehen an der Akte und führen ihre Frist, der Bericht ist ein PDF | Vorgabe | übernommen | 6 | `apps/server/src/reports/obligations.test.ts`, `apps/server/src/reports/pdf.test.ts` | |
| V-41 | Zuordnungen und Bewertungen der KI sind Vorschläge, bis ein Mensch sie bestätigt | Vorgabe | übernommen | 7 | `apps/server/src/fit/service.test.ts`, `apps/server/src/reports/mcp.test.ts` | |
| V-42 | Bedingungen an den Verein werden je Programm bewertet, Bedingungen an das Projekt je Idee | Vorgabe | übernommen | 7 | `packages/foerderung/src/fit.test.ts`, `apps/server/src/fit/api.test.ts` | |
| V-43 | Profil und Ideen werden Feld für Feld freigegeben, eine Änderung lässt die Freigabe erlöschen | Vorgabe | übernommen | 7 | `apps/server/src/fit/api.test.ts`, `apps/server/src/fit/service.test.ts` | |
| V-44 | Ungeklärte Punkte und Ausschlussgründe werden beim Verfolgen zu offenen Fragen, ein Ausschluss braucht eine Begründung | Vorgabe | übernommen | 7 | `apps/server/src/fit/pursue.test.ts` | |
| V-45 | Pflichten werden schon am Treffer erfasst und nach der Bewilligung mit dem Bescheid abgeglichen | Vorgabe | übernommen | 7 | `apps/server/src/fit/pursue.test.ts` | |
| V-46 | Eine Seite je Fördergeber, abweichende Schreibweisen führt ein Mensch zusammen | Vorgabe | übernommen | 7 | `apps/server/src/fit/api.test.ts`, `apps/server/src/fit/records.test.ts` | |
| V-47 | Die Priorität setzt ein Mensch mit Begründung, eine Erfolgsquote in Prozent gibt es nicht | Vorgabe | übernommen | 7 | `apps/server/src/fit/stale.test.ts`, `apps/server/src/fit/input.ts` | |
| V-48 | Bundesquellen wöchentlich, Landesquellen und Websuche monatlich, andere Quellen mit eigenem Rhythmus | Vorgabe | übernommen | 8 | `apps/server/src/suche/run.ts`, `packages/foerderung/src/search.test.ts`, `apps/server/src/suche/sources.test.ts` | |
| V-49 | Änderungen an bekannten Programmen schlägt die Suche nur vor, ein Mensch entscheidet | Vorgabe | übernommen | 8 | `apps/server/src/suche/changes.test.ts` | |
| V-50 | Ändern sich Idee, Profil oder Bedingung, wird neu bewertet | Vorgabe | übernommen | 8 | `apps/server/src/suche/run.test.ts`, `apps/server/src/suche/proposal-edges.test.ts` | |
| V-51 | Ein neuer Treffer der Suche braucht die Seite des Förderers als Quelle | Vorgabe | übernommen | 8 | `apps/server/src/suche/run.test.ts` | |
| V-52 | DSEE und Reflecta werden nie automatisch abgerufen | Vorgabe | übernommen | 8 | `packages/foerderung/src/search.test.ts`, `skills/foerdersuche/scripts/pages.test.ts` | |
| V-53 | Bleibt ein Suchlauf aus, meldet die App das per E-Mail | Vorgabe | übernommen | 8 | `apps/server/src/reminders/search.test.ts` | |
| V-54 | Die KI prüft den fertigen Antrag gegen die Kriterien und legt Aufgaben an | Vorgabe | übernommen | 8 | `skills/foerderantrag/SKILL.md` | |
| V-55 | Ablehnungsgründe fließen in die nächste Suche ein | Vorgabe | übernommen | 3 | `apps/server/src/mcp/views.ts`, `docs/pakete/03-mcp.md`; der Suchlauf liest sie mit den Treffern | |
| V-56 | Die Suche deckt auch Förderungen der EU ab | Vorgabe | übernommen | 18 | `skills/foerdersuche/scripts/export.ts`, `skills/foerdersuche/scripts/export.test.ts`, `apps/server/src/suche/run.ts` | |
| V-57 | Die Stiftungssuche des Bundesverbands wird nie automatisch abgerufen | Vorgabe | übernommen | 18 | `packages/foerderung/src/search.test.ts`, `skills/foerdersuche/scripts/pages.test.ts` | |
| V-58 | Das Logo des Vereins ersetzt das neutrale Zeichen. Nur geprüftes SVG, nur mit Sitzung, nur als Bild | Vorgabe | übernommen | Gestaltung | `apps/server/src/logo/svg.test.ts`, `apps/server/src/logo/api.test.ts`, `e2e/logo.spec.ts` | |
