# Paket 5: Fristen, Aufgaben, E-Mails

## Ziel

Nach dem Antrag geht nichts mehr unter. Fristen und Aufgaben stehen an der Akte, das Vereinspostfach wird rechtzeitig
erinnert und die Fristen stehen im Vereinskalender. Der Bescheid ist mit seinen wichtigsten Angaben erfasst.

## Entscheidungen des Maintainers (31.12.2026)

- Der Bescheid bleibt schlank. Auflagen, Mittelabruf und Nachweise werden als Fristen oder Aufgaben eingetragen.
- Erinnerungen gehen nur an das Vereinspostfach, eine Mail je zuständiger Person. Zuweisen geschieht dort von Hand.
- Eine zuständige Person ist freiwillig.
- Feste Stufen: Fristen 30, 14, 7 und 1 Tag vorher, Aufgaben 7 und 1 Tag vorher, dazu einmal nach Ablauf.
- Wochenmail am Montag, nur wenn es etwas zu berichten gibt.
- Die App schreibt Fristen selbst in einen Kalender (CalDAV). Zugriff auf Mails bekommt sie nicht.
- Das Recht „Schreiben“ darf Fristen und Aufgaben anlegen und ändern. Abhaken, wieder öffnen, löschen und der Bescheid
  bleiben Menschen vorbehalten.

## Fristen und Aufgaben

- Ein Eintrag gehört zu einer Akte und hat Art (`frist` oder `aufgabe`, danach fest), Titel (einzeilig, 1 bis 200 Zeichen),
  Datum, Notiz (bis 1000 Zeichen), zuständige Person, Erledigt-Zeitpunkt mit Name und `version`. Eine Frist braucht ein
  Datum, bei einer Aufgabe darf es fehlen.
- Die Antragsfrist bleibt an der Akte und wird nicht kopiert. Sie zählt als offene Frist, solange die Akte im Entwurf und
  die Frist bekannt ist. Dafür bekommt die Akte eine zuständige Person. Sie ist auch die Vorauswahl für neue Einträge in
  der Oberfläche. Sie zu ändern lässt eine Freigabe nicht erlöschen und geht in jedem Status.
- Wird eine Person entfernt, wird „zuständig“ leer. Einträge lassen sich in jedem Status der Akte bearbeiten, außer bei
  `verworfen`. Erledigte Einträge sind gesperrt, bis ein Mensch sie wieder öffnet.
- Verworfene Akten erinnern nicht und stehen nicht im Kalender. Nach dem Zurückholen gelten ihre Einträge wieder. Bei
  abgelehnten und abgeschlossenen Akten wird weiter erinnert, dort kann etwa ein Widerspruch offen sein.
- Jede Änderung steht im Protokoll der Akte, bei MCP mit dem Namen des Zugangs.

## Bescheid

- Bewilligter Betrag in ganzen Cent, Bescheiddatum, Aktenzeichen, Projektzeitraum von und bis, eine Datei (Prüfung wie bei
  Anlagen, bis 10 MB). Alles darf fehlen und heißt dann „unklar“. Von liegt nicht nach Bis.
- Bearbeitbar bei `bewilligt` und `abgeschlossen`, mit Version, nur mit Sitzung. Die Datei liegt in der Datenbank,
  getrennt von den Anlagen des Antrags.

## Morgenmail

- Ab 7 Uhr in Europe/Berlin, einmal je Kalendertag. War der Server aus, holt er den Lauf am selben Tag nach. Was nach dem
  Lauf eingetragen wird, kommt am nächsten Morgen.
- Je Eintrag und Datum gilt die kleinste Stufe, die mindestens so groß ist wie die verbleibenden Tage. Am Tag selbst gilt
  Stufe 1, danach die Stufe „abgelaufen“. Sie wird erinnert, wenn sie für dieses Datum noch nicht dran war. So holt eine
  Mail nach einem Ausfall oder bei einem spät eingetragenen Datum genau eine Erinnerung nach.
- Eine Mail je zuständiger Person und eine für alles ohne Person. Betreff: `Alex: 2 Fristen, 1 Aufgabe` oder
  `Nicht zugeordnet: 1 Frist`. Je Eintrag: Titel, Akte, Datum, verbleibende Tage und Link zur Akte.
- **Verschoben:** Ändert sich ein Datum oder wird es entfernt (auch die Antragsfrist, in der App oder über MCP), steht das
  mit altem und neuem Datum in der nächsten Morgenmail. Mehrere Änderungen ergeben eine Zeile vom ersten zum letzten Stand,
  hin und zurück keine. Für das neue Datum beginnen die Stufen von vorn.
- Reiner Text. Titel und Namen können keine Kopfzeilen einschleusen.

## Wochenmail

- Montags ab 7 Uhr, eine Mail. Fällt der Lauf aus, holt der Server ihn in derselben Woche nach.
- Neue Treffer (Status `neu`, noch in keiner Wochenmail), offene Fristen bis heute plus drei Monate samt abgelaufenen,
  mit Akte und zuständiger Person, dazu Fristen neuer Treffer. Aufgaben stehen nicht darin. Ohne Inhalt keine Mail.

## Genau einmal

- Empfänger und Absender ist immer die Adresse aus `ZUWENDUNG_MAIL_FROM`. Dieser Weg kann keine andere Adresse anschreiben
  und keinen Antrag senden, die Regel „kein Absenden im Hintergrund“ gilt für Förderer unverändert.
- Ein Lauf legt Mails und Erinnerungsmarken in einer Transaktion an, erst danach wird zugestellt. Zwei Instanzen oder zwei
  Takte zur selben Zeit ergeben keine zweite Mail.
- **Fehlgeschlagen** (sicher nicht angenommen): neuer Versuch alle 15 Minuten am selben Tag, die Wochenmail in derselben
  Woche. Danach gibt der nächste Lauf ihre Marken und Änderungen wieder frei und nimmt sie neu auf.
- **Ungeklärt** (Abbruch nach Beginn der Übertragung, Absturz): kein neuer Versuch. Die App zeigt es mit dem Inhalt der Mail,
  bis ein Mensch es bestätigt. Fremde laufende Zustellungen werden wie beim Antrag nach zwei Minuten Laufzeit ungeklärt.
- Ohne Mail-Einstellungen läuft nichts und es werden keine Marken gesetzt.

## Kalender

- `ZUWENDUNG_CALDAV_URL` mit der Adresse des Kalenders samt Benutzer und App-Passwort, optional. HTTPS, nur lokal auch HTTP.
  Zugangsdaten gehen nur als Basic Auth an genau diese Origin, Umleitungen werden nicht verfolgt. Weder Adresse noch
  Zugangsdaten stehen in Logs, Fehlern, Datenbank oder Oberfläche.
- Jede offene Frist samt Antragsfristen ist ein ganztägiger Termin mit Titel, Akte, zuständiger Person und Link. Erledigt,
  gelöscht oder verworfen heißt: Termin weg. Aufgaben stehen nicht im Kalender.
- Einweg: Die App legt nur eigene Termine an, ändert und löscht nur sie und liest sonst nichts. Änderungen von Hand im
  Kalender ändern in der App nichts.
- Abgleich im Hintergrund, nur Unterschiede. Fehler werden mit wachsendem Abstand bis 60 Minuten wiederholt und gezeigt. Ein
  Ausfall stört weder App noch Mails. Wechselt der Kalender, wird alles neu angelegt.

## Oberfläche

- Akte: Abschnitte „Fristen und Aufgaben“ (anlegen, ändern, erledigen, wieder öffnen, löschen mit Rückfrage), „Zuständig“
  und bei bewilligten Akten „Bescheid“. Ein Konflikt lässt die Eingaben stehen, wie in Paket 2.
- Neue Seite „Fristen“ in der Hauptnavigation: alles Offene nach Datum, filterbar nach Person, dazu der Zustand von Mails und
  Kalender (aus, in Ordnung, Problem). Die Startseite zeigt bei den nächsten Fristen auch die neuen Einträge.

## MCP

Nur für „Schreiben“: `fristen_lesen` (mit Personen nach Kennung und Name, ohne E-Mail), `frist_anlegen`, `frist_aendern`.
Sie gelten für Fristen und Aufgaben. Erledigen, öffnen, löschen, Bescheid und Zustand der Mails sind auch intern nicht
erreichbar.

## Nicht in diesem Paket

Zahlungen, Belege, Bericht (Paket 6), Zuweisen im Postfach, persönliche Mails, eigene Stufen, wiederkehrende Einträge,
Rückweg aus dem Kalender, Ablauf der Vereinsunterlagen.

## Abnahme

- `bun run check`, `bunx checks`, `bun run e2e` und `bun audit` sind grün, nichts übersprungen. Migrationstest mit gefüllter
  Datenbank.
- Tests mit gestellter Uhr belegen: jede Stufe genau einmal, spät eingetragen, Ausfall über Tage, verschoben, hin und zurück,
  Zeitumstellung, Monatsende, zwei gleichzeitige Läufe, fehlgeschlagen mit Freigabe am nächsten Tag, ungeklärt ohne
  Wiederholung, Neustart, Wochenmail ohne Inhalt.
- Der SMTP-Testserver bekommt nur Mails an die Vereinsadresse. Ein CalDAV-Testserver belegt Anlegen, Ändern, Löschen, Ausfall,
  Umleitung und Sonderzeichen.
- Mit einem Token antworten alle neuen Routen mit 401. Die Werkzeugliste je Recht stimmt genau.
- E2E: Frist und Aufgabe anlegen, zuordnen, verschieben, erledigen, Bescheid eintragen; axe ohne Befund auf den neuen Seiten,
  hell und dunkel, Handy und Desktop.
- Vor dem Betrieb gegen einen echten Kalender in Kontext prüfen, dazu ein App-Passwort nur mit Kalenderrechten.
