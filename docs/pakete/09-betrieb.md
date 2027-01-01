# Paket 9: Betrieb mit Backup

## Ziel

Die App läuft dauerhaft auf dem eigenen Server, nur im privaten Netz. Jede Nacht entsteht ein Backup an einem zweiten Ort.
Die Rücksicherung ist vor den ersten echten Daten einmal vollständig durchgespielt. Der Quelltext ist öffentlich.

Adressen, Ports, Zeiten und der Ablauf auf dem Server stehen in einem privaten Serverplan, nicht in diesem Repo.

## Entscheidungen des Maintainers (01.01.2027)

- Umfang: App und Backup. Der automatische Suchlauf auf dem Server wird Paket 10 mit eigenem Auftrag.
- Das Repo wird öffentlich. Die private Mailadresse des Maintainers kommt vorher aus dem ganzen Verlauf.
- Backup: nachts kurzer Stopp, Archiv des ganzen Datenordners, mehrere Stände lokal und an einem zweiten Ort. Der
  `ZUWENDUNG_SECRET_KEY` liegt getrennt im Passwortspeicher.
- Start ohne Mail und Kalender. Beides wird später mit dem neuen Vereinspostfach eingeschaltet und getestet.
- Bis Rücksicherung und dritte Kopie getestet sind, enthält die App nur Beispieldaten.
- Zuerst hat nur der Maintainer Zugang. Weitere Vorstandsmitglieder folgen mit den echten Daten und erreichen dann nur
  diese App, keine anderen Dienste auf dem Server.

## Reihenfolge und Freigaben

Jeder Schritt beginnt erst, wenn der vorige abgenommen ist. „Okay“ heißt: eigene Freigabe durch den Maintainer.

| Schritt | Inhalt | Okay nötig für |
| --- | --- | --- |
| 1 | Neues Repo mit bereinigtem Verlauf, noch privat | diesen Plan |
| 2 | Code, Tests, Image, Anleitung | PR und Merge |
| 3 | Repo öffentlich, Version 0.1.0, Image öffentlich | Veröffentlichen |
| 4 | Server, Backup, Rücksicherung mit Beispieldaten | Serverplan |
| 5 | Echte Daten, weitere Personen, Mail und Kalender | jede Stufe einzeln |

## Schritt 1: Repo umziehen

Ein neu geschriebener Verlauf im alten Repo reicht nicht: GitHub behält unter `refs/pull/` die alten Stände der PRs. Diese
Verweise lassen sich nicht überschreiben.

- Das alte Repo heißt danach `zuwendung-archiv`, bleibt privat und unverändert. PR 1 bis 11 sind nur dort zu lesen.
- Vorher eine vollständige Kopie als `git bundle` sichern und mit `git bundle verify` prüfen.
- In einer frischen Kopie mit `git filter-repo` die Adresse bei Autor und Committer durch die anonyme GitHub-Adresse
  ersetzen. Im selben Lauf den Vornamen im Beispiel von Auftrag 05 durch einen erfundenen ersetzen.
- Ergebnis prüfen: gleiche Zahl an Commits, keine andere persönliche Adresse in Autor, Committer und Commit-Texten, und der
  Inhalt von `main` unterscheidet sich nur in der Zeile aus Auftrag 05.
- Neues privates Repo `zuwendung` anlegen und nur `main` und den Branch dieses Pakets hochladen.
- Künftige Commits nutzen die anonyme Adresse: im Repo per `git config`, auf GitHub mit „Keep my email addresses private“.
  Sonst schriebe ein Merge im Browser die Adresse wieder hinein.

Zurück: Neues Repo löschen und das alte umbenennen. Solange alles privat ist, geht dabei nichts verloren.

## Schritt 2: Code

### Cookies

- Better Auth bekommt `advanced.cookiePrefix: "zuwendung"`. Cookies gelten je Hostname, nicht je Port. Mit der Vorgabe
  `better-auth` überschreibt ein anderes Programm auf demselben Hostnamen die Anmeldung.
- Ein Test belegt zuerst den Fehler: Die Anmeldung setzt nur Cookies mit eigenem Präfix, und ein fremdes Cookie
  `better-auth.session_token` stört die Sitzung nicht. Die Einstellungen von `withBaseline` bleiben dabei erhalten.

### Image

- Basis-Images im `Containerfile` mit Digest festhalten.
- Neuer Workflow für Versions-Tags `v*`: Image bauen, `image-test.sh` und `restore-test.sh` bestehen lassen, dann genau
  dieses geprüfte Image nach `ghcr.io` hochladen und den Digest in der Zusammenfassung ausgeben.
- `packages: write` bekommt nur der Job, der hochlädt. Er läuft nie für PRs. Fremde Actions sind dort auf einen Commit
  festgelegt. Der Tag muss zur Version in `package.json` passen und auf einem Commit von `main` liegen.
- `image-test.sh` startet das Image wie im Betrieb: Dateisystem nur lesbar, `/tmp` als tmpfs, keine Capabilities,
  `no-new-privileges`, Speichergrenze, benanntes Volume für uid 65532. Zusätzlich prüft es einen Neustart auf demselben
  Volume und ein geordnetes Ende nach SIGTERM.

### Rücksicherungstest

`scripts/restore-test.sh IMAGE` läuft in der CI und braucht nur Docker:

1. App mit leerem Volume starten, einrichten, anmelden, Treffer, Akte und eine Datei über die normale API anlegen.
2. App stoppen und das Volume als `tar.gz` packen.
3. Nach dem Backup noch einen Eintrag anlegen. Er darf nach der Rücksicherung nicht mehr da sein.
4. Volume löschen, neu anlegen, Archiv mit Besitzer und Rechten zurückspielen.
5. App ohne Einrichtungscode starten, anmelden und Einträge und Datei Byte für Byte vergleichen.
6. Gegenproben: Ein beschädigtes Archiv und ein Archiv ohne Datenbank lassen den Test mit klarer Meldung scheitern.

### Anleitung

- Neue `docs/betrieb.md`: Variablen, Beispiel für Compose ohne echte Adressen, Einrichtung, Backup, Rücksicherung, Update,
  Rückweg, Bedeutung des Schlüssels. Sie warnt, dass `-wal` und `-shm` einer alten Datenbank vor der Rücksicherung weg müssen.
- Updates: erst Backup, dann neuer Digest. Migrationen gehen nur vorwärts. Zurück zur alten Version geht es nur mit dem
  Backup von vorher.
- README auf den heutigen Stand bringen, `docs/plan.md` und Auftrag 08 auf Paket 10 umstellen.

## Schritt 3: Veröffentlichen

Vorher prüft ein Agent, der den Code nicht geschrieben hat:

- Ganzer Verlauf mit `gitleaks`, dazu Suche nach Adressen, Hostnamen, lokalen Pfaden, IBANs und Namen, auch in Dateien, die
  es nur früher gab.
- Im neuen Repo PR-Texte, Kommentare und Actions-Logs. Lizenzen der Abhängigkeiten, Schriften und Testdateien.
- Ob `docs/` Angaben zum Verein oder zum Server enthält.

Danach schaltet der Maintainer das Repo öffentlich. **Was einmal öffentlich war, lässt sich nicht sicher zurückholen.**

- `main` nur über PR mit grüner CI, Tags `v*` nur durch den Maintainer. Workflows von außen brauchen eine Freigabe.
  Secret Scanning mit Push-Schutz und private Meldung von Sicherheitslücken einschalten.
- Diese Regeln stehen vor dem ersten Tag. Bei einem Tag gilt die Workflow-Datei des getaggten Commits, der Workflow
  selbst schützt also nicht vor jemandem mit Schreibrecht.
- Tag `v0.1.0` setzen. Das Paket auf `ghcr.io` ist zuerst privat. Erst das geprüfte Image wird öffentlich geschaltet, auch
  das lässt sich nicht rückgängig machen.
- Prüfen: Abruf ohne Anmeldung, Quelltext-Link der App im privaten Fenster, Version im Repo und im Image gleich.

## Schritt 4: Server

Umsetzung nur nach dem privaten Serverplan. Er muss mindestens enthalten:

- Snapshot vor dem Umbau, Rückweg je Teilschritt, keine neue Regel in der Firewall, keine öffentliche Adresse.
- Image mit Version und Digest, gehärtet wie im Image-Test, an `127.0.0.1` gebunden, Speichergrenze, HTTPS im privaten Netz.
- Ein eigener Hostname nur für die App, am besten ab dem ersten Start, spätestens vor den echten Daten. Passkeys gelten nur
  für den Hostnamen, unter dem sie eingerichtet wurden.
- `ZUWENDUNG_TRUSTED_PROXIES` enthält nur die Adresse, von der die Weiterleitung kommt. Ein gefälschtes
  `X-Forwarded-For` ändert die erkannte Adresse nicht.
- Schlüssel und Einrichtungscode erscheinen nicht in Chat, Log oder Repo. Nach der Einrichtung wird der Code entfernt, und
  die App startet ohne ihn.
- Tägliches Backup ab dem ersten Tag, Meldung bei Fehlern.

### Rücksicherung in zwei Stufen

1. **Lesetest, wiederholbar:** Das neueste Archiv vom zweiten Ort holen und mit der lokalen Kopie vergleichen.
   `integrity_check` und `foreign_key_check` bestehen, Zahl der Einträge ausgeben, gespeicherte Prüfsummen der Dateien neu
   berechnen. Dann startet das Image auf einer Kopie, ohne Netz, ohne Mail und Kalender und mit einem Wegwerf-Schlüssel, und
   wird gesund. Die Kopie wird danach gelöscht.
2. **Ernstfall, einmal vor den echten Daten:** Beispieldaten mit Datei anlegen, Backup abwarten, danach einen weiteren
   Eintrag anlegen. App stoppen, Volume leeren, aus dem Archiv vom zweiten Ort zurückspielen, starten. Anmeldung mit
   Passwort und Passkey klappt, die Datei ist gleich, der spätere Eintrag fehlt. Dauer und Ablauf kommen in die Anleitung.

Der Lesetest läuft danach monatlich und nach jedem Update mit Migration. Im Ernstfall fehlt höchstens, was seit dem letzten
Backup eingegeben wurde, also bis zu einem Tag.

### Speicherbedarf

Jede Freigabe hält ihre Anlagen dauerhaft fest, im ungünstigen Fall rund 40 MB. 50 solche Freigaben ergeben etwa 2 GB. Bei
17 vollen Archiven sind das rund 34 GB für alle Backups zusammen. PDF und Bilder lassen sich kaum weiter packen.

Für den Start reicht das. Ab 5 GB Datenbank wird neu entschieden, etwa über weniger Stände oder Backups mit Dublettenabgleich.
Der Lesetest gibt die Größe aus und warnt ab diesem Wert. Dateien werden nicht automatisch gelöscht.

## Schritt 5: Stufen nach dem Start

| Stufe | Voraussetzung |
| --- | --- |
| Echte Daten | Eigener Hostname, Lesetest und Ernstfall bestanden, dritte Kopie außerhalb von Server und zweitem Ort getestet, Meldung bei Backup-Fehlern getestet, Beispieldaten durch leeren Neustart entfernt |
| Weitere Personen | Echte Daten erlaubt. Mit einem fremden Konto geprüft: App erreichbar, jeder andere Dienst und SSH nicht |
| Mail | Neues Vereinspostfach. Erst an eine eigene Adresse. Vorher nachsehen, welche Erinnerungen beim Einschalten nachkommen |
| Kalender | Zugang nur mit Kalenderrechten, erst mit einem Testkalender |

Bis zur Stufe „Mail“ gibt es keine Erinnerungen an Fristen. Das steht auch in der Anleitung.

## Wer was macht

| Aufgabe | Wer |
| --- | --- |
| Repo-Umzug, Server | Claude im Hauptchat |
| Code aus Schritt 2 | GPT |
| Erste Prüfung des PR | Claude, frischer Agent |
| Zweite Prüfung des PR | frischer Agent, weder Autor noch erster Prüfer, belegt Codefehler mit fehlschlagendem Test |
| Sicherheitsprüfung | eigener frischer Agent mit dem Auftrag unten |
| Prüfung des Serverplans und der Protokolle | GPT, nur lesend, ohne Zugangsdaten |
| Veröffentlichen, Kontoeinstellungen, Geheimnisse eintragen | Maintainer |

Nach der letzten Korrektur folgt eine kurze Nachprüfung durch einen Agenten, der sie nicht geschrieben hat.

## Sicherheitsprüfung

Zwei Durchgänge: vor dem Merge am Code, nach Schritt 4 am laufenden Dienst. Fragen:

- **Gemeinsamer Hostname:** Der Browser schickt Cookies auch an andere Programme auf demselben Hostnamen. Was könnte ein
  übernommenes Nachbarprogramm mit Sitzung, Passkey oder Anfragen an die API anfangen? Reichen Herkunftsprüfung und
  `freshAge`? Falls nicht, braucht die App vor den echten Daten einen eigenen Hostnamen. **Antwort aus dem ersten
  Durchgang:** Sie reichen nicht. Ein übernommenes Nachbarprogramm bekäme das Sitzungscookie und könnte damit die API
  aufrufen. Der eigene Hostname ist deshalb Pflicht.
- **Netz:** Welche Ports sind von außen, im privaten Netz und aus anderen Containern erreichbar?
- **Weiterleitung:** Lassen sich Adresse, Herkunft oder Begrenzung der Anmeldeversuche fälschen?
- **Geheimnisse:** Stehen sie in Logs, Image, Backup oder Prozessliste? Der Schlüssel liegt nicht im Archiv. Das Archiv
  enthält aber alle Inhalte und ist ohne eigene Verschlüsselung lesbar.
- **Lieferweg:** Kann ein fremder PR, Tag oder eine Action ein Image veröffentlichen? Läuft auf dem Server genau der geprüfte
  Digest?
- **Öffentliches Repo:** Verrät es etwas über Verein, Personen oder Server?

Offene Befunde mit hoher Schwere sperren den nächsten Schritt. Andere nennt der PR unter „Offen“.

## Nicht in diesem Paket

Automatischer Suchlauf mit Benutzer, Token und Zeitplan, die offenen Punkte zum Suchlauf aus Paket 8, Zugriff aus dem
Internet, Aufräumen alter Anlagen, Verschlüsselung der Backups durch die App, automatische Updates.

## Abnahme

- `bun run check`, `bunx checks`, `bun run e2e`, `bun audit`, `image-test.sh` und `restore-test.sh` sind grün, nichts
  übersprungen.
- Der öffentliche Verlauf enthält keine private Adresse, keine Geheimnisse und keine Angaben zu Verein oder Server.
- Das Image lässt sich ohne Anmeldung laden. Auf dem Server läuft genau der veröffentlichte Digest.
- Die App überlebt einen Neustart des Servers. Anmeldungen bei Nachbarprogrammen und in der App stören sich nicht.
- Ein Backup aus dem Zeitplan liegt lokal und am zweiten Ort. Lesetest und Ernstfall sind mit Datum und Dauer protokolliert.
- Beide Prüfungen, beide Sicherheitsdurchgänge und die Nachprüfung sind dokumentiert, mit Befunden und Ungeprüftem.
- Die Stufen aus Schritt 5 gehören nicht zur Abnahme. Bis zu ihrer Freigabe bleibt es bei Beispieldaten.
