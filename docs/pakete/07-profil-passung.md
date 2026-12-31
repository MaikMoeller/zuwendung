# Paket 7: Vereinsprofil, Projektideen, Fördergeber, Passung

## Ziel

Der Verein beschreibt sich und seine Ideen einmal. Jedes Förderprogramm hat Bedingungen mit Fundstelle, die gegen Verein
und Idee bewertet sind. Der Einstieg geht über Programm, Idee oder Fördergeber. Pflichten aus der Ausschreibung sind von
Anfang an bekannt und werden nach der Bewilligung mit dem Bescheid abgeglichen.

„Programm“ heißt in diesem Auftrag der bestehende Treffer. Es gibt keine zweite Tabelle dafür.

## Entscheidungen des Maintainers (31.12.2026)

- Bedingungen an den Verein werden je Programm einmal bewertet, Bedingungen an das Projekt für jede verknüpfte Idee
  einzeln. Ohne Idee bleiben sie „unklar“.
- Ein Assistent schlägt Bedingungen, Fundstellen und Bewertungen vor. Sie gelten als Vorschlag, bis ein Mensch bestätigt.
- Die Freigabe für die Suche gilt je Feld, am Anfang ist alles intern. Ändert sich ein freigegebener Text, erlischt seine
  Freigabe. Nachweise und Kontakte haben keinen Schalter.
- Die Priorität (hoch, mittel, niedrig) setzt ein Mensch mit kurzer Begründung, ein Assistent darf vorschlagen. Daneben
  stehen die Zahlen erfüllt, unklar und Ausschlussgründe. Es gibt keine Prozentquote.
- Trotz bestätigtem Ausschlussgrund darf ein Mensch das Programm mit Begründung verfolgen. Der Punkt wird offene Frage.
- Ein neuer Gebername bekommt automatisch eine Seite, abweichende Schreibweisen führt ein Mensch zusammen.
- Ein Programm kann mehrere Akten haben, jede mit höchstens einer Idee und eigener Frist.

## Vereinsprofil

- Felder: Rechtsform, Sitz, Wirkungsgebiet, Satzungszwecke, Tätigkeiten, Zielgruppen, bisherige Projekte. Je Feld Text,
  Freigabe und `version`. Leer heißt „unklar“ und lässt sich nicht freigeben.
- Eine beschlossene, noch nicht eingetragene Fassung der Satzungszwecke steht getrennt daneben, ist nie freigegeben und wird
  nirgends verwendet. „Eingetragen“ mit Datum übernimmt sie. Die Freigabe erlischt dabei.
- Nachweise der Gemeinnützigkeit sind markierte Vereinsunterlagen aus Paket 4 mit ihrer Gültigkeit, keine zweite Ablage.

## Projektideen

- Titel, Problem, Ziel, Zielgruppe, Maßnahmen, Ort, Zeitraum, Satzungszwecke als Text, dazu Gesamtkosten und
  Finanzierungsbedarf in ganzen Cent. Nur der Titel ist Pflicht. Je Feld eine Freigabe wie im Profil, eine `version` je Idee.
- Ideen lassen sich archivieren und wieder öffnen, nicht löschen. Archivierte Ideen sieht die Suche nicht.
- Idee und Programm werden von beiden Seiten verknüpft und gelöst. Eine Verknüpfung mit Akte lässt sich nicht lösen.

## Fördergeber

- Seite mit Name, weiteren Schreibweisen, Schwerpunkten, Fördergebiet, Originalquellen (Adresse, letzte und nächste
  Prüfung), Ansprechpartnern, früheren Kontakten (Datum, wer, was). Dazu Programme, Akten, bewilligte Summe und offene
  Pflichten, die aus dem Bestand kommen und nicht noch einmal gespeichert werden.
- Zuordnung über den Namen nach `normalize`. Beim Anlegen und Ändern von Programm und Akte wird der Geber gefunden oder
  angelegt. Beim Start bekommen vorhandene Einträge ohne Geber einen, in TypeScript, weil SQLite Umlaute nicht
  vergleicht. Der Lauf ist wiederholbar.
- Zusammenführen: Alles zieht zum Ziel um, der alte Name bleibt als Schreibweise und landet künftig dort. Der Freitext in
  Programm und Akte bleibt, damit keine Freigabe erlischt.
- Überfällige Quellenprüfungen zeigt die Liste. Erinnern und automatisch prüfen kommt in Paket 8.

## Programm

- Eckdaten, jeweils leer gleich „unklar“: Förderart, Förderquote (ganze Prozent), Eigenanteil, förderfähige Kosten, Beginn
  vor Bewilligung (ja, nein, unklar), Berichtspflichten, Aufwand 1 bis 5.
- Fristart zusätzlich zum Fristzustand: fester Tag, jährlicher Stichtag, Antragsfenster (von, bis), laufend, pausiert. Die
  App rechnet keinen Stichtag ins nächste Jahr weiter. Ist er vorbei, heißt der nächste „noch nicht bestätigt“.
- Bedingung: Art `verein` oder `projekt`, Text, Fundstelle (Pflicht), `version`, Stand `vorschlag` oder `bestaetigt`.
- Bewertung: `erfuellt`, `unklar` oder `nicht_erfuellt` mit Begründung, Stand, wer und wann. Fehlt sie, gilt „unklar“. Je
  Bedingung und Idee gibt es höchstens eine bestätigte und einen Vorschlag. Ein Vorschlag ersetzt nie die bestätigte.
- Ausschlussgrund ist nur eine bestätigte Bedingung mit bestätigtem `nicht_erfuellt`. Vorschläge zählen gesondert.
- Eine Bewertung merkt sich den Stand von Bedingung und Profil oder Idee. Ist einer neuer, steht dort „seit der Bewertung
  geändert“. Eine geänderte Bedingung mit bestätigtem Ausschluss bleibt sichtbar und wird nicht still aufgehoben.
- Nötige Unterlagen: Name, Fundstelle, freiwillig verknüpfte Vereinsunterlage. Angezeigt wird vorhanden, fehlt, abgelaufen
  oder „läuft vor der Frist ab“. Fehlt das Ablaufdatum, steht „Gültigkeit unklar“.
- Erwartete Pflichten: Art wie in Paket 6, Titel, Zeitpunkt als Text („drei Monate nach Projektende“), Fundstelle,
  geforderte Inhalte, „Belege mitschicken“. Sie erzeugen keine Frist.
- Eckdaten, Bedingungen, Unterlagen und Pflichten bleiben auch nach dem Verfolgen bearbeitbar.

## Verfolgen und Bewilligung

- Verfolgen legt eine Akte mit freiwilliger, verknüpfter Idee und eigener Frist an und geht auch bei `verfolgt` erneut.
  Gibt es eine laufende Akte, verlangt der Server eine Bestätigung (409 mit den Akten). `verworfen`, `abgelehnt` und
  `abgeschlossen` gelten als nicht laufend.
- Gibt es für Verein oder gewählte Idee einen Ausschlussgrund, verlangt der Server eine Begründung. Sie steht im Verlauf,
  jeder Grund wird offene Frage im Antrag und sperrt dort die Freigabe, bis ein Mensch antwortet.
- Auch jede ungeklärte Bedingung an Verein oder gewählte Idee wird beim Verfolgen offene Frage. Unbestätigte Vorschläge
  gelten dabei als ungeklärt.
- Bei `bewilligt` und `abgeschlossen` zeigt die Akte alle erwarteten Pflichten zum Abgleich, jede einzeln: übernehmen
  (Datum und Fundstelle aus dem Bescheid), geändert übernehmen oder mit Begründung verwerfen. Übernahme legt eine
  Pflicht aus Paket 6 samt Frist an. Ohne Datum bleibt sie „unklar“. Zweimal übernehmen geht nicht. Wird die Pflicht
  gelöscht, ist der Abgleich wieder offen.

## Oberfläche

- Neue Seiten „Verein“, „Ideen“ und „Fördergeber“ in der Hauptnavigation, dazu je eine Detailseite für Idee und Geber.
- Programm: Abschnitte Eckdaten, Passung, Unterlagen, Pflichten, Akten. Die Passung zeigt je Bedingung Bewertung,
  Fundstelle und Begründung, Vorschläge mit „Bestätigen“ und „Ändern“. Die Liste zeigt Priorität und die drei Zahlen.
- Akte: Idee, Passung zum Nachlesen, Unterlagen, Pflichtenabgleich. Freigaben sagen in einem Satz, wer mitliest.

## MCP

- „Suche“: `profil_lesen` und `ideen_lesen` geben nur freigegebene Felder. `treffer_lesen` zeigt Eckdaten, Bedingungen und
  Pflichten, keine Bewertungen, Prioritäten, Ideen oder Akten. `treffer_anlegen` nimmt Eckdaten, Bedingungen,
  Bewertungsvorschläge, Unterlagen und Pflichten in einem Aufruf mit. Bestehende Programme ändert die Suche nicht.
- „Schreiben“ zusätzlich: Profil und Ideen ganz lesen, `passung_lesen`, `bedingung_vorschlagen`, `bewertung_vorschlagen`,
  `prioritaet_vorschlagen`, `programmpflicht_anlegen`.
- Kontakte, Nachweise, Freigeben, Bestätigen, Verfolgen, Zusammenführen und Abgleich sind über MCP auch intern nicht
  erreichbar. Eine Bewertung für eine Idee, die der Zugang nicht sieht, antwortet wie eine unbekannte.
- Profil und Ideen tragen beim Lesen einen `stamp` über genau die Texte, die der Zugang sieht. Eine Bewertung nennt ihn,
  bei bestehenden Bedingungen auch deren `contentVersion`. Hat sich der Inhalt geändert, antwortet sie `stale_version`.
- `passung_lesen` nennt bei einer Unterlage, die mit einem Gemeinnützigkeitsnachweis verknüpft ist, keinen Status.
- Anfragen dürfen bis 2 MiB groß sein, `treffer_anlegen` nimmt höchstens 200 Bewertungen je Aufruf.

## Nicht in diesem Paket

Suchlauf, automatische Hinweise auf Änderungen, Neubewertung, Erinnerung an Quellenprüfungen, Import einer Sammlung,
Dateiablage am Geber, Vorlagen aus Ideen für Antragstexte.

## Abnahme

- `bun run check`, `bunx checks`, `bun run e2e` und `bun audit` sind grün, nichts übersprungen. Migrationstest mit gefüllter
  Datenbank, Trigger und Freigaben bleiben erhalten.
- Tests belegen: ungeklärtes Kriterium bleibt „unklar“, Vorschlag überschreibt nichts Bestätigtes, Bewertung je Idee
  getrennt, „seit der Bewertung geändert“, Freigabe erlischt bei Textänderung, Dublette, zwei Schreibweisen mit Umlaut,
  Zusammenführen, zwei Akten, Ausschluss mit Begründung und offener Frage, Pflichtenabgleich genau einmal.
- Zugriff: Token bekommt auf allen neuen Routen 401. Die Werkzeugliste je Recht stimmt genau. Kein interner Text,
  Kontakt, Nachweis oder Aktenname erscheint in einer Antwort an die Suche, auch nicht in Fehlern und Dubletten.
- E2E mit erfundenen Daten: Einstieg über Programm, Idee und Geber; axe ohne Befund, hell und dunkel, Handy und Desktop.
