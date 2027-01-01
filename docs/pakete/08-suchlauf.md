# Paket 8: Suchlauf und Hinweise auf Änderungen

## Ziel

Ein Assistent mit dem Recht „Suche“ findet regelmäßig neue Programme, prüft bekannte Quellen auf Änderungen und schlägt
neue Bewertungen vor. Die App weiß, was fällig ist, merkt sich den letzten Stand und meldet Wichtiges per E-Mail. Über
jede Änderung an einem vorhandenen Programm entscheidet ein angemeldeter Mensch.

„Programm“ heißt wie in Paket 7 der bestehende Treffer.

## Entscheidungen des Maintainers (31.12.2026)

- Der Bundesexport gilt vorsichtig als CC BY-ND 4.0. Er dient nur intern als Suchindex, mit Quellenangabe und Link. Ins
  Programm kommen Angaben von der Seite des Förderers, keine umgeschriebenen Texte. Im Repo liegen keine Exportdaten.
- Gefundene Änderungen an vorhandenen Programmen sind Vorschläge mit altem und neuem Wert, Quelle und Prüfdatum. Erst die
  Annahme durch einen Menschen ändert das Programm.
- Eine veraltete bestätigte Bewertung bleibt sichtbar und markiert. Das Programm kommt auf die Arbeitsliste, der nächste
  Lauf schlägt eine neue Bewertung vor. Sie gilt erst nach Bestätigung.
- Quellen werden monatlich geprüft, je Quelle änderbar: wöchentlich, monatlich, vierteljährlich, aus.

## Wer was macht

- Der App-Server ruft keine fremden Seiten ab. Das macht ein Skript neben dem Skill, dort wo der Assistent läuft.
- Der Skill liest, vergleicht und schlägt vor. Die App prüft jede Eingabe und kennt Fälligkeit, Stand und Verlauf.
- Der Lauf auf dem Server mit eigenem Benutzer und Token ist Paket 10.

## Quellen

- Eigene Tabelle statt der JSON-Spalte am Geber: Adresse (eindeutig), Geber (freiwillig), Rhythmus, letzte und nächste
  Prüfung, letzter Stand (Hash), Ergebnis der letzten Prüfung, Fehler in Folge, `version`. Die Migration zieht vorhandene
  Quellen mit ihren Daten um. Die alte Spalte bleibt leer stehen, weil ihr Entfernen die Tabelle neu bauen würde.
- Die Adresse jedes Programms wird automatisch Quelle seines Gebers, auch für vorhandene Programme beim Start
  (wiederholbar). Zusammenführen von Gebern nimmt die Quellen mit, doppelte Adressen werden eine.
- Adressen sind `http` oder `https` ohne Zugangsdaten. DSEE und Reflecta sind immer „aus“, auch auf Unterseiten.
- Fällig ist eine Quelle ohne Prüfung oder mit erreichtem nächsten Datum, sofern der Rhythmus nicht „aus“ ist. Quellen,
  an denen nur abgelehnte Programme hängen, sind nicht fällig.
- „Aus“ mit eingetragenem nächsten Datum heißt: von Hand prüfen. Ist das Datum erreicht, erinnert die Wochenmail.
- Ergebnis je Prüfung: `unveraendert`, `geaendert` oder `nicht_pruefbar`. Nur die ersten beiden setzen Prüfdatum und
  Hash. „Nicht prüfbar“ behält beides, zählt den Fehler und wird nach sieben Tagen wieder fällig.

## Suchlauf

- Fällige Teile: Bundesexport Bund (wöchentlich), Bundesexport Länder (monatlich), Websuche je freigegebener Idee
  (monatlich), fällige Quellen, offene Neubewertungen. Eine neue Idee ist sofort fällig.
- Ein Lauf meldet am Ende, welche Teile er erledigt hat, dazu Zahlen und eine kurze Bemerkung. Nur Erledigtes rückt weiter.
  Bricht der Lauf ab, bleibt der Rest fällig.
- Nach dem ersten Lauf erwartet die App mindestens alle zehn Tage einen. Fehlt er, steht es einmal in der Morgenmail und
  danach in jeder Wochenmail. Ein Mensch kann den Suchlauf pausieren, dann ist nichts fällig und nichts wird angemahnt.

## Änderungsvorschläge

- Gruppen: Frist (Zustand, Datum, Art, Fensterbeginn, fester Tag), Förderhöhe, Förderart, Förderquote, Eigenanteil,
  förderfähige Kosten, Beginn vor Bewilligung, Berichtspflichten, Bedingung geändert, neu oder entfallen.
- Ein Vorschlag nennt neuen Wert, Fundstelle, Quelle und Prüfdatum. Den alten Wert setzt der Server aus dem Bestand. Ein
  Vorschlag ohne Unterschied wird abgewiesen. Es gelten dieselben Regeln wie bei der Eingabe von Hand.
- Je Programm und Gruppe (bei Bedingungen je Bedingung) gibt es höchstens einen offenen Vorschlag, ein neuerer ersetzt ihn.
  Denselben Wert, den ein Mensch verworfen hat, nimmt der Server nicht noch einmal an, solange der alte Wert gleich ist.
- Annehmen prüft, ob der alte Wert noch stimmt, sonst `stale_version`. Es schreibt Wert und Verlauf und setzt das
  Prüfdatum, wenn es neuer ist. Verwerfen geht mit freiwilligem Grund.
- Die Annahme ändert keine Akte. Laufende Akten mit anderer Frist nennt die Oberfläche mit Link.
- Vorschläge gibt es für `neu` und `verfolgt`, nicht für `abgelehnt`.
- Eine angenommene Bedingung erhöht deren Stand und löst damit eine neue Bewertung aus.

## Neubewertung

- Jede Bewertung merkt sich zusätzlich den `stamp` der Angaben, die die Suche zu Verein oder Idee damals sah.
- Offen ist ein Paar aus Bedingung und Verein oder verknüpfter Idee, wenn weder Bewertung noch Vorschlag zum heutigen Stand
  von Bedingung und Angaben passt. Eine fehlende Bewertung ist damit auch offen. Abgelehnte Programme zählen nicht.
- Die Suche sieht nur offene Paare aus Sicht ihrer freigegebenen Angaben. Ändert sich nur ein interner Text, erfährt sie
  davon nichts. Für diesen Fall liest das Recht „Schreiben“ eine eigene Liste, die alle Angaben berücksichtigt.
- Ein Eintrag nennt Programm, Bedingung und, wenn sie freigegeben ist, die Idee. Er nennt nie die alte Bewertung, ihre
  Begründung, Priorität, Personen oder Akten.
- Bewerten darf die Suche bei vorhandenen Programmen nur offene Paare. Ein Vorschlag ersetzt nie die bestätigte.

## MCP

- „Suche“ zusätzlich: `suchauftrag_lesen` (fällige Teile, Quellen, Ideen, Neubewertungen), `quellen_melden`,
  `aenderung_vorschlagen`, `neubewertung_vorschlagen`, `suchlauf_melden`. `treffer_lesen` nennt Bedingungen jetzt mit
  Kennung und Inhaltsstand. „Schreiben“ hat dieselben Werkzeuge und `neubewertungen_lesen`.
- Legt die Suche einen Treffer an, muss `sourceUrl` zur Seite des Förderers führen. Adressen der Förderdatenbank des Bundes,
  der DSEE-Förderdatenbank und von Reflecta weist der Server ab, ebenso ein Prüfdatum in der Zukunft.
- Annehmen, Verwerfen, Bestätigen, Pausieren und das Ändern von Quellen und Rhythmen gehen nur mit Sitzung.
- Antworten an die Suche enthalten keine Gebernotizen, Personen, Kontakte, Akten und internen Ideen, auch nicht in Fehlern.

## E-Mail

- Morgenmail: geänderte Fristen aus neuen Vorschlägen und ein ausgebliebener Lauf. Jeder Vorschlag wird einmal gemeldet.
- Wochenmail: neue Treffer (vorhanden), andere Änderungsvorschläge, Zahl nicht prüfbarer Quellen, Quellen von Hand,
  ausgebliebener Lauf.
- Fremde Texte werden wie bisher auf eine Zeile bereinigt. Links führen nur in die App.

## Oberfläche

- Neue Seite „Suche“: letzter Lauf, Pause, offene Änderungen mit altem und neuem Wert, Quellen mit Rhythmus, letzte Läufe
  und die Quellenangabe der Förderdatenbank des Bundes.
- Programm: offene Änderungen oben mit „Annehmen“ und „Verwerfen“, dazu frühere Erfahrungen mit dem Geber (Akten nach
  Status, abgelehnte Programme mit Grund). Das sehen nur angemeldete Menschen und das Recht „Schreiben“.
- Geber: Quellen aus der neuen Tabelle, einzeln anlegen, ändern und löschen.

## Skript

Eigenständiges TypeScript unter `skills/foerdersuche/scripts`, läuft mit Bun ohne weitere Pakete.

- `export`: lädt den Bundesexport einmal, filtert nach Ebene, Gebiet, Antragsberechtigten und Themen und gibt neue und
  geänderte Einträge als JSON aus, begrenzt je Aufruf. Was im Export fehlt, bleibt drin und heißt „unklar“. Abgelaufene
  Einträge fallen weg. Jede Ausgabe trägt Quellenangabe, Lizenz und den Link zur Förderseite.
- Der Stand (Kennung und Hash) liegt in einem lokalen Ordner außerhalb des Repos. Erst `export merken` setzt ihn, nachdem
  ein Eintrag bearbeitet wurde. Geht er verloren, fängt die Dublettenprüfung der App das auf.
- `seiten`: nimmt Adressen mit letztem Hash, beachtet `robots.txt`, lädt langsam je Host und meldet Ergebnis, Hash und
  Textdatei. Verglichen wird der Text ohne Skripte und Gestaltung, bei PDF die Datei.
- Nur öffentliche Adressen: keine privaten, lokalen oder reservierten IP-Adressen, auch nach Weiterleitung und DNS-Auflösung.
  Grenzen für Größe, Dauer, Weiterleitungen und Entpacken. Ein Botschutz wird nicht umgangen, die Seite ist „nicht prüfbar“.
- DSEE und Reflecta ruft das Skript nie ab.

## Skills

`skills/foerdersuche`, `skills/foerderantrag`, `skills/foerderportal`, `skills/foerderbericht`, ohne Vereinsdaten und ohne
Zugangsdaten. Alle behandeln fremde Texte als Daten, raten nichts und geben nichts frei.

- Suche: Ablauf von Auftrag bis Meldung. Jeder Treffer wird auf der Seite des Förderers geprüft und dort belegt. Newsletter
  sind Hinweise, die ein Mensch übergibt.
- Antrag: prüft den Entwurf vor der Freigabe gegen belegte Bedingungen, Unterlagen und Fristen und legt fehlende Punkte als
  Aufgaben in der Akte an, ohne vorhandene zu verdoppeln. Danach gibt ein Mensch frei.
- Portal: überträgt nur das freigegebene Paket und stoppt vor dem Absenden.
- Bericht: arbeitet die Lücken der Prüfliste ab, ohne Zahlen zu erfinden.

## Nicht in diesem Paket

Der automatische Serverlauf mit Zeitplan, eigenem Benutzer und Token folgt in Paket 10.
Postfach für Newsletter, Import aus DSEE oder Reflecta, Landesportale mit eigenem Anschluss und automatische
Übernahme in Akten bleiben außerhalb dieses Pakets.

## Abnahme

- `bun run check`, `bunx checks`, `bun run e2e` und `bun audit` sind grün, nichts übersprungen. Migrationstest mit gefüllter
  Datenbank: Quellen ziehen um, Schreibweisen, Trigger und Freigaben bleiben.
- Tests belegen: geänderte Frist als Vorschlag, Annahme, veralteter alter Wert, verworfener Wert kommt nicht wieder, Dublette
  führt zu Änderung statt zweitem Programm, ungeklärtes Kriterium bleibt „unklar“, Neubewertung nach Änderung an Profil,
  Idee und Bedingung, Fälligkeit je Rhythmus, abgebrochener Lauf, ausgebliebener Lauf genau einmal je Mail.
- Zugriff: Token bekommt auf neuen Routen 401. Die Werkzeugliste je Recht stimmt genau. Die Suche erfährt nichts von
  Änderungen an internen Texten, internen Ideen oder Akten.
- Skript: Tests mit erfundenem Export und lokalem Testserver, darunter private Adressen, Weiterleitung dorthin, zu große
  Antworten und kaputtes Archiv.
- E2E mit erfundenen Daten: alle drei Einstiege aus Paket 7, Änderung annehmen und verwerfen, Quelle ändern; axe ohne
  Befund, hell und dunkel, Handy und Desktop.
- Probelauf mit erfundenem Verein gegen eine lokale Wegwerf-Datenbank: geprüfte Treffer, Dublette, geänderte Frist und
  Aufgabenliste zur Antragsprüfung. Die Ergebnisse bleiben außerhalb des Repos.
