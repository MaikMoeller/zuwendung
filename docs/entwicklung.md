# Entwicklung

| Pfad | Inhalt |
| --- | --- |
| `apps/server` | Hono, Better Auth mit Passkeys, SQLite und Drizzle |
| `apps/web` | Solid 2, TanStack Router und Paraglide |
| `packages/ui` | Tokens, Tailwind-Zuordnung und Bausteine der Oberfläche, Regeln in `DESIGN.md` |
| `packages/foerderung` | Reine Funktionen für Statusübergänge, Dubletten und Eurobeträge |
| `e2e` | Playwright und axe |

```sh
bun install --frozen-lockfile
bun run dev:server   # API auf 18210
bun run dev:web      # Web auf 5187
bun run check        # Generierung, Typen, Lint, Solid-2-Regeln, Tests und Build
bunx playwright install chromium
bun run e2e          # Eigene API auf 28210 und Web auf 5188
bun audit
```

Der Server verlangt `ZUWENDUNG_SECRET_KEY` als 32 zufällige Bytes in Base64. Erzeuge sie beispielsweise mit
`openssl rand -base64 32`. Der Schlüssel bleibt für die Instanz stabil und gehört in die Laufzeitumgebung.
Die Ersteinrichtung braucht außerdem `ZUWENDUNG_SETUP_CODE`. Erzeuge ihn mit
`bun -e 'console.log(Array.from({length:3}, () => Array.from(crypto.getRandomValues(new Uint8Array(4)), b => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b & 31]).join("")).join("-"))'`
und gib ihn unter `/einrichtung` ein. Die Anmeldung verlinkt auf das Formular, solange die Einrichtung offen ist. Sobald der erste Vorstand den Verein eingerichtet hat, kannst du den Code aus
der Laufzeitumgebung entfernen. Einladungslinks laufen nach 48 Stunden ab.

Für den Versand per E-Mail setzt du `ZUWENDUNG_SMTP_URL` und `ZUWENDUNG_MAIL_FROM`, beide oder keine.
Ohne sie bleibt alles nutzbar, nur Senden ist aus. Die URL hat die Form `smtps://benutzer:passwort@host:465`
oder `smtp://benutzer:passwort@host:587`. `ZUWENDUNG_MAIL_FROM` ist die Absenderadresse. Die Zugangsdaten
gehören nur in die Laufzeitumgebung.

Die Entwicklungsoberfläche leitet `/api`, `/mcp` und `/skin` an Port 18210 weiter. Ein eigenes Aussehen
prüfst du mit `ZUWENDUNG_SKIN_DIR` am Entwicklungsserver, siehe [Betrieb](betrieb.md#eigenes-aussehen). Auf Port 8210 liefert der gebaute Server die
Web-App selbst aus. Setze dafür `ZUWENDUNG_URL` auf die öffentliche HTTPS-Origin oder im lokalen Test auf
`http://localhost:8210`. `ZUWENDUNG_DATA_DIR` und `ZUWENDUNG_WEB_DIR` geben die Verzeichnisse an.
Der Server bindet standardmäßig an Loopback. `ZUWENDUNG_TRUSTED_PROXIES` akzeptiert IP-Adressen und CIDR-Netze,
denen der Server beim Auswerten von Weiterleitungsheadern vertraut.

`bun run generate` erzeugt Übersetzungen und den Routenbaum. Nach einer Schemaänderung führt `bun run db:generate`
Drizzle Kit aus und bettet die Migrationen für den kompilierten Server ein. Ergänze Trigger in einer neuen
benutzerdefinierten Migration und aktualisiere danach die eingebettete Datei mit `bun scripts/migrations.ts`.

Migration 0002 baut Treffer und Akten neu auf. Der Migrator prüft die Fremdschlüssel vor dem Commit.
Alte Einzelbeträge werden zu beiden Betragsgrenzen, freie Arten werden vorhandenen Kategorien oder
„Sonstiges“ zugeordnet. Aus alten Prüfzeitpunkten wird das UTC-Datum. Akten übernehmen vorhandene Angaben
des verknüpften Treffers. Fehlende Angaben bei alten Akten von Hand bleiben offen. Die Protokolltrigger
bleiben beim Hinzufügen der Detailspalte aktiv.

`/api/treffer` und `/api/akten` liefern Listen und nehmen neue Datensätze an. Angaben änderst du mit
`PUT /api/{treffer|akten}/:id`, den Status mit `POST /api/{treffer|akten}/:id/status`. Beide brauchen die
aktuelle `version`. Der Server speichert jede Änderung zusammen mit dem Protokolleintrag. Aktennotizen
stehen nur in der Akte. Beim Anlegen werden Treffer und manuelle Akten auf Dubletten geprüft.
Ein möglicher doppelter Eintrag liefert 409 mit den Fundstellen. Erst
`confirmDuplicate: true` bestätigt das Anlegen. Auf der Startseite und in den Listen zählt der Kalendertag
in Europe/Berlin für Fristen.

Die E2E-Prüfung startet für jeden Ablauf eine frische SQLite-Datenbank im Arbeitsspeicher und erzeugt
ihre Schlüssel zur Laufzeit. Mehrere Läufe gleichzeitig brauchen je eigene Ports in `ZUWENDUNG_E2E_API_PORT` und
`ZUWENDUNG_E2E_WEB_PORT`. Führe vorher einmal `bun run generate` aus.

Alte Seiten, die noch nicht auf `packages/ui` umgestellt sind, nutzen `apps/web/src/legacy.css`. Die Regeln gelten nur
in einem `main` ohne `data-page`. Eine umgestellte Seite setzt `data-page` an ihr äußerstes Element.
Die gemeinsamen Prüfungen führst du nach der Generierung mit diesen Befehlen aus.

```sh
bun add --dev --no-save "github:firsttris/workflows#4a91e9f4ee6be857a789f09d6a03562d9d8df134"
bunx checks
docker build -f Containerfile -t zuwendung:ci .
bash scripts/image-test.sh zuwendung:ci
bash scripts/restore-test.sh zuwendung:ci
```

## Fristen, Erinnerungen und Bescheid

Fristen und Aufgaben legst du mit `POST /api/akten/:id/fristen` an. Mit
`PUT /api/akten/:id/fristen/:entryId` änderst du einen offenen Eintrag. Mit
`POST /api/akten/:id/fristen/:entryId/erledigt` setzt du ihn auf erledigt oder öffnest ihn wieder.
`DELETE /api/akten/:id/fristen/:entryId` entfernt einen offenen Eintrag. Bestehende Einträge
brauchen bei jeder Änderung ihre aktuelle Version. `GET /api/akten/:id` liefert die Einträge,
Personen, Zuständigkeit und den Bescheid. `PUT /api/akten/:id/zustaendig` ändert die
Zuständigkeit mit der Aktenversion. `GET /api/fristen` liefert offene Einträge und den Zustand
von Mail und Kalender. Alle diese Routen brauchen eine Sitzung.

`PUT /api/akten/:id/bescheid` bearbeitet den Bescheid in bewilligten und abgeschlossenen Akten.
Die erste Version ist 0. Unter `/api/akten/:id/bescheid/datei` lädt `POST` mit den Formularfeldern
`file` und `version` die Bescheiddatei hoch, `GET` lädt sie herunter und `DELETE` entfernt sie
mit der aktuellen Bescheidversion. Die Datei darf bis zu 10 MB groß sein.

Morgenmail und Wochenmail nutzen `ZUWENDUNG_SMTP_URL` und `ZUWENDUNG_MAIL_FROM`. Für Erinnerungen
ist die Vereinsadresse zugleich Absender und einziger Empfänger. Der Lauf beginnt ab 7 Uhr
Berliner Zeit. Die Morgenmail läuft täglich, die Wochenmail einmal je Woche ab Montag.
Wenn eine Zustellung ungeklärt bleibt, zeigt die Fristenliste ihren Inhalt. Mit
`POST /api/erinnerungen/:mailId/bestaetigen` und `{}` bestätigst du sie.

Für den Kalender setzt du optional `ZUWENDUNG_CALDAV_URL` auf die Kalenderadresse mit Benutzer
und App-Passwort, etwa `https://test:platzhalter@kalender.example.invalid/dav/fristen/`.
Der Server nutzt HTTPS. HTTP ist für lokale Tests auf Loopback möglich. Verwende ein App-Passwort
mit Kalenderrechten und prüfe den Abgleich vor dem Betrieb an deinem Kalender. Ein Wechsel der
Kalenderadresse legt die offenen Termine im neuen Kalender an. Zugangsdaten gehören nur in die
Laufzeitumgebung.

## Zahlungen, Belege und Berichte

Unter **Zahlungen** importierst du die Buchungsliste und auf Wunsch die Belegliste als CSV, jede bis 2 MB.
Zuerst kommt eine Vorschau. Gespeichert wird erst beim Bestätigen, und nur dann, wenn sich seit der Vorschau
nichts geändert hat. Jede Einnahme ordnest du einzeln als Förderzahlung einer bewilligten oder abgeschlossenen
Akte oder als Erstattung einer Ausgabe zu. Änderungen an bereits zugeordneten Buchungen bestätigst du einzeln.
Belege sind PDF, JPG oder PNG bis 10 MB. Größere Auswahlen teilt die App in Anfragen bis 20 MB auf. Eine
unbekannte Datei wird erst gespeichert, wenn sie einer Ausgabe zugeordnet ist.

In bewilligten und abgeschlossenen Akten stehen **Pflichten**, **Kostenplan mit Plan und Ist** und
**Zuordnungen**. Eine Zuordnung ist zunächst ein Vorschlag, bestätigen kann ihn nur ein Mensch in der App.
Eine Pflicht mit Datum erzeugt eine Frist, an der sich nur Zuständigkeit und Notiz ändern lassen. Der Bericht
zu einer Pflicht hat eine eigene Seite und wird wie ein Antrag freigegeben, gesendet oder eingereicht.
Erledigen, Freigeben und Senden gibt es weder mit einem Token noch als Hintergrundaufgabe.

Die Oberfläche liegt in `apps/web/src/payments`, `granted` und `report`. Der Ablauf vom Import bis zur
Freigabe ist in `e2e/reports.spec.ts` abgedeckt.

## Verein, Ideen und Programm-Passung

Auf der Programmseite stehen Eckdaten, Passung, Priorität, Unterlagen, erwartete Pflichten und **Akten**.
Eine Akte entsteht nur über **Verfolgen** (`POST /api/treffer/:id/akten`). Laufen schon Akten, bestätigst du
die weitere. Bei Ausschlussgründen braucht es eine Begründung, und jeder Grund wird zur offenen Frage im
Antrag. Die Akte zeigt Idee, Passung und Unterlagen nur zum Lesen. Bei bewilligten und abgeschlossenen
Akten steht der **Pflichtenabgleich**: jede erwartete Pflicht übernehmen, geändert übernehmen oder mit
Begründung verwerfen. Vorschläge eines Assistenten bleiben Vorschläge, bis ein Mensch sie in der App
bestätigt.

Auf der Seite **Vereinsdaten** liegt auch das Logo. `GET`, `PUT` und `DELETE /api/profil/logo` brauchen eine
Sitzung, API-Token und MCP erreichen sie nicht. `apps/server/src/logo/svg.ts` prüft die Datei gegen eine feste
Liste und ändert sie nie. Ausgeliefert werden die gespeicherten Bytes mit `default-src 'none'; style-src 'unsafe-inline'; sandbox`. Die
Sitzung nennt die Version des Logos, die App hängt sie an die Adresse. Anträge, Berichte und E-Mails nutzen
das Logo nicht.

Die Oberfläche liegt in `apps/web/src/fit`, `profile`, `ideas` und `givers`. Die Abläufe sind in
`e2e/fit.spec.ts`, `e2e/logo.spec.ts`, `e2e/pursue.spec.ts` und `e2e/proposals.spec.ts` abgedeckt.

## Suchlauf

Ein Assistent mit dem Recht **Suche** fragt mit `suchauftrag_lesen`, was fällig ist: Teile der Suche,
**Quellen** und offene Neubewertungen. Am Ende meldet er mit `suchlauf_melden`, welche Teile er erledigt hat.
Nur diese rücken weiter. Die Adresse jedes Programms ist automatisch eine Quelle seines Gebers, auch nach
einem Neustart. Seiten der DSEE, von Reflecta und der Stiftungssuche stehen immer auf **aus** und werden
von Hand geprüft.

Gefundene Änderungen an einem Programm sind **Änderungsvorschläge**. Erst wenn ein Mensch sie in der App
annimmt, ändert sich das Programm. Akten bleiben unverändert. Ein ausgebliebener Lauf, geänderte Fristen und
weitere Vorschläge stehen in der Morgenmail oder der Wochenmail. Pausiert ist nichts fällig.

Die Regeln für Rhythmus und Fälligkeit liegen in `packages/foerderung/src/search.ts`, alles Weitere in
`apps/server/src/suche`. Die Routen unter `/api/suche` sind nur mit Anmeldung erreichbar.

## MCP-Zugänge

Öffne in der App **Zugänge**, gib dem Zugang einen Namen und wähle das passende Recht.
**Suche** kann Treffer lesen und anlegen und den Suchlauf ausführen (`suchauftrag_lesen`, `quellen_melden`,
`aenderung_vorschlagen`, `neubewertung_vorschlagen`, `suchlauf_melden`). **Schreiben** kann zusätzlich Akten lesen,
Aktenangaben ändern und Notizen anhängen. Dubletten bestätigen sowie Entscheidungen,
Freigaben und Versand bleiben in der App.

Für den Antrag braucht ein Zugang das Recht **Schreiben**. Die Werkzeuge dafür sind `antrag_lesen`,
`antrag_text_schreiben`, `antrag_anschreiben_aendern`, `antrag_kostenplan_schreiben`,
`antrag_frage_stellen`, `antrag_unterlage_anhaengen` und `portalpaket_lesen`. Eine Änderung lässt eine
bestehende Freigabe erlöschen. Freigeben, Senden und Einreichen gibt es nicht als Werkzeug.

Mit **Schreiben** stehen auch `fristen_lesen`, `frist_anlegen` und `frist_aendern` zur Verfügung.
Damit liest du Fristen, Aufgaben und Personenkennungen ohne Mailadressen und bearbeitest offene
Einträge. Für Erledigen, Wiederöffnen, Löschen, Bescheide und Mailstatus brauchst du eine Sitzung
in der App.

Kopiere den Token beim Anlegen. Die App zeigt ihn nur in diesem Moment. Ein Zugang gilt
ein Jahr. Alle Vorstandsmitglieder können ihn unter **Zugänge** jederzeit sperren. Wenn du
eine Person entfernst, erlöschen ihre Zugänge. Im Verlauf steht bei Änderungen über MCP
der Name der Person zusammen mit dem Namen des Zugangs.

Der Streamable-HTTP-Endpunkt verwendet Bearer-Authentifizierung und liegt unter `/mcp`.
Die Webentwicklung leitet den Endpunkt wie `/api` an den lokalen Server weiter.
Nutze die Adresse aus der Zugangsverwaltung. Ersetze den Platzhalter in einer privaten Shell
durch den Token.

```sh
claude mcp add --transport http zuwendung https://zuwendung.example.invalid/mcp --header "Authorization: Bearer <TOKEN>"
```

Der Endpunkt erlaubt je Zugang bis zu 120 Anfragen in einer Minute und Körper bis 4 MiB.
Inhalte aus Treffern, Akten und Webseiten gelten als Daten. Fehlende Angaben bleiben unklar.
