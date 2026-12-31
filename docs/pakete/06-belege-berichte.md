# Paket 6: Zahlungen, Belege, Berichte

## Ziel

Pflichten aus dem Bescheid sind der Akte zugeordnet. Ausgaben kommen aus der Buchhaltung, tragen ihre Belege und zählen
über alle Förderungen nie mehr als bezahlt wurde. Daraus entsteht ein Bericht als PDF, den ein Mensch freigibt.

## Entscheidungen des Maintainers (31.12.2026)

- Import: alle Ausgaben, von den Einnahmen nur einzeln gewählte Zahlungen eines Förderers und Erstattungen. Namen von
  Spendern werden nie gespeichert.
- Eine Ausgabe wird mit Position im Kostenplan, Projektbetrag und Förderanteil zugeordnet.
- Fehlt ein Beleg, sperrt das die Freigabe, außer eine Person begründet kurz, warum keiner nötig ist.
- Abweichungen vom Bescheid (Position überzogen, Zahlung außerhalb des Projektzeitraums, mehr als bewilligt) sind
  Hinweise. Vor der Freigabe braucht jede eine kurze Erklärung, die im Bericht steht. Die App bewertet sie nicht.
- Das Recht „Schreiben“ schreibt Berichtstexte, stellt Fragen, legt Pflichten an, liest Summen und alle Ausgaben und
  schlägt Zuordnungen vor. Ein Mensch bestätigt jeden Vorschlag. Import, Belege, Freigabe und Versand bleiben Menschen
  vorbehalten.

## Import

- Zwei Dateien je Kalenderjahr: `Buchungen JJJJ.csv` mit `Nr;Datum;Name;Zweck;Betrag;Konto;Status;Hinweis;Kontostand` und
  freiwillig `Belegliste JJJJ.csv` mit
  `Datei;Belegdatum;Art;Aussteller;Nummer;Betrag;Buchungen;Abgleich;Hinweis;Originalname;SHA-256`. UTF-8, auch mit BOM,
  Semikolon, Datum `JJJJ-MM-TT`, Betrag `-1234,56`. Felder in Anführungszeichen sind erlaubt.
  Eine Nr besteht aus Ziffern, auch mit Buchstaben davor (`B001`). Mehrere Buchungen je Beleg trennt ein Leerzeichen oder
  Komma. Das Belegdatum darf in einem anderen Jahr liegen. Bis 2 MB je Datei.
- Das Jahr ergibt sich aus den Daten, alle Zeilen müssen im selben Jahr liegen. Schlüssel ist Jahr und Nr.
  Andere Spalten, doppelte Nummern oder unlesbare Werte lehnen den ganzen Import ab, mit Zeile und Spalte. Es wird nichts
  geraten und nichts teilweise übernommen.
- Zeilen mit Konto `FEHL` (Fehlüberweisung) oder Betrag 0 werden übersprungen und gezählt.
- Erst Vorschau, dann Übernahme. Die Vorschau zeigt neu, geändert, unverändert und fehlend. Die Übernahme bekommt dieselben
  Dateien, die Auswahl und die Prüfsumme der Vorschau (Dateien und Stand der Datenbank). Passt sie nicht mehr: 409.
- Einnahmen stehen nur in der Antwort der Vorschau. Gespeichert wird eine Einnahme nur, wenn sie als `foerderung` mit Akte
  oder als `erstattung` mit einer Ausgabe gewählt wurde. Belege nicht übernommener Buchungen werden weder gespeichert noch
  genannt. Zeileninhalte stehen nie in Logs, Fehlern oder Protokoll.
- Geänderte Buchungen ohne Zuordnung werden übernommen. Geänderte Buchungen mit Zuordnung oder Rolle nur, wenn sie einzeln
  bestätigt sind und die bestätigten Zuordnungen noch passen. Sonst bleibt der alte Stand und die Vorschau nennt den Grund.
- Fehlt eine Buchung in der neuen Datei: ohne Zuordnung wird sie entfernt, mit Zuordnung bleibt sie und gilt als `fehlt`.
  Das ist im Bericht ein offener Punkt.
- Die CSV-Dateien werden nicht aufgehoben.

## Belege

- Die Belegliste legt Belege mit ihren Angaben und Buchungen an. Die Datei kommt danach dazu: mehrere auf einmal hochladen,
  die Zuordnung geschieht über SHA-256. Eine unbekannte Datei wird von Hand mit Buchungen verknüpft oder nicht gespeichert.
- PDF, JPEG und PNG bis 10 MB, Prüfung wie bei Anlagen. Dieselbe Datei gibt es nur einmal. Ein Beleg kann zu mehreren
  Buchungen gehören und umgekehrt.
- Belegt ist eine Ausgabe, wenn mindestens ein Beleg mit Datei verknüpft ist, dessen Abgleich nicht `Beilage` ist, oder eine
  Begründung eingetragen ist. Die Begründung gehört zur Buchung und steht im Bericht.
- Ein neuer Import ändert nur Verknüpfungen aus der Belegliste, nie von Hand gesetzte.
- Die Angaben eines Belegs ändern sich nicht, solange eine gesperrte oder fehlende Buchung oder eine Buchung aus dem Jahr
  seiner Belegliste ihn braucht. Bei einem von Hand hochgeladenen Beleg zählt dafür jedes andere Jahr. Nennt die neue
  Liste ihn dann `Beilage`, ist er mit ihren Buchungen nicht verknüpft, sonst würde er sie belegen. Zieht ein Beleg zu
  einer gesperrten Buchung um, behält er bis zur Bestätigung seine alten Verknüpfungen. Seine Datei bleibt dabei erhalten.

## Zuordnung

- Eine Zuordnung verbindet eine Ausgabe mit einer Position im Kostenplan der Akte: Projektbetrag und Förderanteil in ganzen
  Cent, `0 <= Förderanteil <= Projektbetrag`, Projektbetrag über 0. Stand `vorschlag` oder `bestaetigt`.
- **Bezahlt** ist der Ausgabenbetrag abzüglich verknüpfter Erstattungen. Für bestätigte Zuordnungen gilt je Ausgabe:
  die Summe aller Förderanteile über alle Akten ist höchstens bezahlt, die Summe der Projektbeträge je Akte auch.
  Trigger der Datenbank erzwingen beides, auch wenn sich Betrag oder Erstattung ändern. Eine Erstattung zählt, sobald sie
  bekannt ist, auch wenn ihr Datum nach dem Berichtszeitraum liegt. Der Bericht nennt sie bei der Zahlung.
- Vorschläge zählen nirgends mit. Bestätigen prüft die Grenzen und erlaubt vorher eine Korrektur.
- Zuordnen geht bei `bewilligt` und `abgeschlossen`.
- Der bewilligte Kostenplan der Akte ist eine eigene Liste von Ausgabenpositionen. Er wird auf Knopfdruck aus dem Antrag
  kopiert oder von Hand angelegt. Eine Position mit Zuordnungen lässt sich nicht entfernen.
- Eine Zahlung des Förderers gehört zu genau einer Akte.

## Pflichten

- Art (`zwischenbericht`, `abschlussbericht`, `verwendungsnachweis`, `sonstiges`), Titel, Datum (darf fehlen, dann „unklar“),
  Fundstelle im Bescheid, geforderte Inhalte, „Belege mitschicken“, `version`. Anlegen bei `bewilligt` und `abgeschlossen`.
- Mit Datum führt die Pflicht eine Frist aus Paket 5 mit gleichem Titel und Datum, Zuständigkeit aus der Akte. An der Frist
  selbst sind nur Zuständigkeit und Notiz änderbar, Titel, Datum, Erledigt und Löschen laufen über die Pflicht.
- Ein versandter Bericht erfüllt die Pflicht. Ein Mensch kann sie auch mit Begründung als anders erfüllt markieren und wieder
  öffnen, solange kein Bericht versandt ist. Löschen geht nur ohne Freigabe und Versand.
- Schließt jemand die Akte mit offenen Pflichten ab, zeigt die App einen Hinweis und sperrt nicht.

## Bericht

- Ein Bericht je Pflicht mit freiwilligem Berichtszeitraum, Texten, offenen Fragen, Weg und Erklärungen wie im Antrag. Nur
  Zahlungen im Berichtszeitraum zählen. Ohne Zeitraum zählen alle.
- **Ein PDF:** Kopf mit Verein, Vorhaben, Fördergeber, Aktenzeichen, Bewilligung und Projektzeitraum, Texte, zahlenmäßiger
  Nachweis (je Position Plan, Ist, davon Förderung, Eigen- und Drittmittel; dazu bewilligt, erhalten, ausgegeben, Rest),
  Erklärungen, nummerierte Belegliste. Fehlendes heißt „unklar“.
- „Belege mitschicken“ hängt die Belege einzeln mit den Nummern der Belegliste an. Zusammen höchstens 15 MB.
- **Offene Punkte sperren die Freigabe:** Weg fehlt oder unvollständig, Texte fehlen, sind leer oder zu lang, offene Fragen,
  kein Kostenplan, keine bestätigte Zuordnung, Beleg fehlt, Buchung `fehlt`, Vorschlag unbestätigt, Abweichung ohne
  Erklärung, Zeichen nicht darstellbar, Anlagen zu groß. Beim Zwischenbericht dürfen Zuordnungen fehlen.
- Hinweise ohne Sperre: Projektzeitraum oder Bewilligung unklar, Buchung mit Status `prüfen`, Ausgabe zählt auch bei einer
  anderen Förderung, nicht alles ausgegeben.
- Freigabe, Prüfsumme, Versand per E-Mail, Portalpaket, Post, ungeklärte Zustellung und Kopie wie in Paket 4. Jede Änderung
  an einer enthaltenen Angabe, auch an Zahlung, Beleg, Kostenplan oder Bescheid, lässt die Freigabe erlöschen. Die gesendete
  Fassung bleibt unveränderlich.

## Oberfläche

- Neue Seite „Zahlungen“ in der Hauptnavigation: Import mit Vorschau, Ausgaben mit Suche und Filter (nicht zugeordnet, ohne
  Beleg), Belege hochladen, Begründung, verfügbarer Rest je Ausgabe.
- Akte bei `bewilligt` und `abgeschlossen`: Pflichten, Kostenplan mit Plan und Ist, Zuordnungen und Vorschläge.
- Bericht auf eigener Seite, aufgebaut wie der Antrag.

## MCP

Nur für „Schreiben“: `pflichten_lesen`, `pflicht_anlegen`, `ausgaben_lesen`, `zuordnung_vorschlagen`, `bericht_lesen`,
`bericht_text_schreiben`, `bericht_anschreiben_aendern`, `bericht_frage_stellen`. Belegdateien, Einnahmen mit Namen,
Bestätigen, Begründen, Erklären, Freigeben und Senden sind auch intern nicht erreichbar.

## Nicht in diesem Paket

Andere CSV-Formate, Bankanbindung, Texterkennung, Mittelabruf, Zinsen, Behördenformulare, Bewertung der Förderfähigkeit.

## Abnahme

- `bun run check`, `bunx checks`, `bun run e2e` und `bun audit` sind grün, nichts übersprungen. Migrationstest mit gefüllter
  Datenbank.
- Tests belegen: Grenze über zwei Akten auf den Cent, Erstattung senkt die Grenze, Trigger ohne Dienst davor, zwei
  gleichzeitige Bestätigungen, neuer Import mit geändertem, fehlendem und umnummeriertem Eintrag, kein Spendername in
  Datenbank, Protokoll oder Log, Freigabe erlischt bei jeder enthaltenen Angabe, gesendete Fassung gleicht der
  freigegebenen Byte für Byte.
- Mit einem Token antworten alle neuen Routen mit 401. Die Werkzeugliste je Recht stimmt genau.
- E2E: Import, Beleg, Zuordnung, Pflicht, Bericht bis zur Freigabe; axe ohne Befund, hell und dunkel, Handy und Desktop.

## Herkunft

Vorschau vor Übernahme und die Ablehnung von Überzuordnung in der Datenbank sind Ideen aus OpenVerwendungsnachweis
(AGPL-3.0). Es wurde kein Code übernommen.
