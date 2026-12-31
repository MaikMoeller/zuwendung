# Paket 4: Antrag, Freigabe, Versand, Portalpaket

## Ziel

In einer Akte entsteht der Antrag: Texte, Kostenplan, Anlagen und offene Fragen. Ein Mensch gibt genau eine Fassung frei.
Nur diese Fassung geht per E-Mail aus der App hinaus oder steht als Paket für Portal und Post bereit. Ändert sich danach
etwas am Antrag, erlischt die Freigabe.

## Entscheidungen des Maintainers (31.12.2026)

- Ein Antrag per E-Mail besteht aus einem kurzen Anschreiben, einem PDF aus Texten und Kostenplan und den Anlagen.
- Wiederkehrende Unterlagen wie die Satzung liegen in einer gemeinsamen Ablage mit optionalem „gültig bis“. An die Akte
  kommt eine Kopie.
- Das Recht „Schreiben“ darf Texte, Anschreiben und Kostenplan schreiben, Fragen stellen und Unterlagen aus der Ablage
  auswählen. Es lädt nichts hoch, entfernt nichts, schließt keine Frage und ändert weder Weg noch Empfänger.
- Solange etwas offen ist, ist die Freigabe gesperrt. Eine Frage lässt sich mit Begründung als nicht nötig schließen.
  Verlangt der Förderer keinen Kostenplan, bestätigt das ein Mensch.
- Absender und Antwortadresse ist das Vereinspostfach. Es bekommt eine Kopie jeder gesendeten Mail.

## Antrag

- **Weg:** E-Mail (Empfängeradresse, Betreff, Anschreiben), Portal (Adresse der Seite) oder Post. Anfangs nicht gewählt.
- **Texte:** Überschrift, Vorgabe des Förderers, Text, optional Höchstzahl der Zeichen, Reihenfolge. Zeichen sind
  Unicode-Codepunkte, ein Zeilenumbruch zählt als eins.
- **Kostenplan:** Ausgaben sowie Förderung, Eigenmittel und Drittmittel mit Bezeichnung und ganzen Cent. Er geht auf, wenn
  Ausgaben und Einnahmen gleich und größer als null sind und eine Förderung enthalten ist.
- **Fragen:** offen, beantwortet (mit Antwort) oder nicht nötig (mit Begründung).
- **Anlagen:** PDF, JPG, PNG, DOCX und XLSX, geprüft an Endung und Inhalt. Je Datei höchstens 10 MB, je Antrag samt PDF
  höchstens 15 MB. Die Dateien liegen in der Datenbank, damit eine Sicherung alles enthält.
- Bearbeiten geht nur, solange die Akte im Entwurf ist und kein Versand läuft oder ungeklärt ist. Jede Änderung braucht
  die aktuelle Version des Antrags.
- Ungespeicherte Eingaben sperren Freigabe, Versand und Einreichen. Hat jemand anderes dasselbe Feld inzwischen geändert,
  zeigt die Seite beide Stände. Ein Mensch wählt, welcher gilt, nichts wird still überschrieben. Auch Leerzeilen am Ende
  zählen als Änderung.
- Getippter Text geht nicht still verloren. Lässt sich der neue Stand nicht laden, bleibt die Seite stehen, sagt das und
  sperrt weitere Schritte bis zum Neuladen. Verschwindet ein Feld, etwa weil jemand den Text löscht oder der Versand
  fertig ist, steht das Getippte weiter zum Kopieren da. Wer die Seite mit ungespeicherten Eingaben verlässt, wird gefragt.

**Offene Punkte** kommen als Liste aus einer Regel in `packages/foerderung`: Weg fehlt, Angaben zum Weg fehlen, kein Text,
leerer Text, Text zu lang, offene Frage, Kostenplan fehlt oder geht nicht auf, Anlagen zu groß, Zeichen im PDF nicht
darstellbar. Ein nicht darstellbares Zeichen wird nie still ersetzt. **Hinweise** sperren nicht: Frist abgelaufen,
Unterlage abgelaufen.

## Fassung und Freigabe

- Die Vorschau zeigt genau, was hinausgeht: Empfänger, Betreff, Anschreiben, PDF, Anlagen mit Größe und bei Portal die
  Texte je Feld. Das PDF ist deterministisch, gleicher Inhalt ergibt gleiche Bytes. Bei Portal entfällt es.
- Eine Prüfsumme (SHA-256) deckt alles ab, was in der Vorschau steht, auch Vereinsname, Name der Akte, Fördergeber und die
  Prüfsummen von PDF und Anlagen.
- Freigeben schickt die Prüfsumme der angesehenen Vorschau mit. Weicht der Stand in der Datenbank ab oder ist etwas offen,
  gibt es keine Freigabe. Die Freigabe speichert die ganze Fassung samt Bytes und Person unveränderlich (Trigger).
- Jede Änderung am Inhalt lässt die Freigabe in derselben Transaktion erlöschen, egal ob in der App oder über MCP, auch
  Name und Fördergeber der Akte. Notizen ändern nichts daran. Zurückändern bringt die Freigabe nicht zurück. Sie erlischt
  auch, wenn die Akte verworfen oder die freigebende Person entfernt wird. Ein Mensch kann sie zurücknehmen.

## Versand per E-Mail

- Eigener Schritt mit Rückfrage, nur mit Sitzung. Jede Person im Vorstand darf eine freigegebene Fassung senden.
- Gesendet werden die gespeicherten Bytes, nichts wird neu erzeugt. Vorher prüft die App in einer Transaktion Freigabe,
  Person und Prüfsumme gegen den aktuellen Antrag und belegt den Versand. Ein Doppelklick sendet einmal.
- **Gesendet:** Der Server des Förderers hat angenommen. Akte wird „eingereicht“, Zeitpunkt, Person und Message-ID stehen
  dabei. **Fehlgeschlagen:** sicher nicht angenommen, erneuter Versand derselben Freigabe ist möglich. **Ungeklärt:**
  Abbruch nach Beginn der Übertragung oder Neustart. Die App sendet nie von selbst erneut, ein Mensch entscheidet
  „angekommen“ oder „nicht angekommen“. Solange die Zustellung noch läuft, lässt sich nichts klären. Eine Zustellung endet
  spätestens nach 40 Sekunden. Sieht eine Instanz einen fremden Versand zwei Minuten lang ohne Ergebnis, zum Beispiel
  nach einem Update oder Absturz, gilt er als ungeklärt. Gezählt wird die Laufzeit der Instanz, nicht die Uhrzeit des
  Servers, die jederzeit korrigiert werden kann.
- Die Kopie an das Vereinspostfach ist eine zweite Zustellung derselben Mail nach der ersten. Scheitert sie, bleibt der
  Antrag gesendet und die App zeigt einen Hinweis.
- `ZUWENDUNG_SMTP_URL` und `ZUWENDUNG_MAIL_FROM`, beide oder keine. Ohne sie bleibt alles nutzbar, nur Senden ist aus.
  Adresse und Zugangsdaten stehen nie in Logs oder Fehlermeldungen.

## Portal und Post

- Die freigegebene Fassung steht als Paket bereit: Texte je Feld mit Zeichenzahl und Kopieren, Kostenplan, Dateien zum
  Herunterladen. Bei Post zusätzlich das PDF.
- Ein Mensch trägt ein, wann eingereicht wurde (nicht in der Zukunft), optional mit Aktenzeichen. Dafür muss die Freigabe
  gelten. Danach ist die Akte „eingereicht“.
- Nach dem Einreichen bleibt die Fassung lesbar. Bewilligt, abgelehnt und abgeschlossen gehen dann bei jeder Akte.

## MCP

Neu und nur für „Schreiben“: `antrag_lesen`, `antrag_text_schreiben` (anlegen oder ändern), `antrag_anschreiben_aendern`,
`antrag_kostenplan_schreiben`, `antrag_frage_stellen`, `antrag_unterlage_anhaengen`, `portalpaket_lesen` (nur gültige
Freigabe für ein Portal). Dateien erscheinen nur mit Name, Typ und Größe. Wer eine Freigabe zum Erlöschen bringt, erfährt
das in der Antwort. Für „Suche“ ändert sich nichts. Freigeben, Zurücknehmen, Senden, Einreichen und Klären sind für MCP
auch intern nicht erreichbar.

## Nicht in diesem Paket

Bescheid, Fristen und Erinnerungen (Paket 5), Bericht (Paket 6), Skills (Paket 8), Zugangsdaten für Portale, HTML-Mails,
Eingang von Antworten, ZIP, Unterschriften.

## Abnahme

- `bun run check`, `bunx checks`, `bun run e2e` und `bun audit` sind grün, nichts übersprungen. Migrationstest mit
  gefüllter Datenbank.
- Tests belegen:
  - Für jede Art von Änderung (Texte, Anschreiben, Weg, Kostenplan, Fragen, Anlagen, Name, Fördergeber) in App und MCP:
    Freigabe erloschen, Senden und Einreichen abgewiesen, auch nach dem Zurückändern.
  - Was ein echter SMTP-Testserver empfängt, entspricht der freigegebenen Fassung Byte für Byte. Eine an den Diensten
    vorbei geänderte Datenbankzeile verhindert den Versand.
  - Zwei gleichzeitige Sendeaufrufe ergeben eine Mail. Abgelehnt, Zeitüberschreitung und Neustart führen in den richtigen
    Zustand und lösen keinen zweiten Versand aus.
  - Jeder offene Punkt sperrt die Freigabe. Eine veraltete Vorschau wird nicht freigegeben.
  - Mit einem Token antworten alle neuen Routen mit 401. Die Werkzeugliste je Recht stimmt genau.
  - Falscher Dateityp, zu große Datei und Dateinamen mit Pfad oder Zeilenumbruch werden abgewiesen oder bereinigt.
- E2E mit SMTP-Testserver: Antrag schreiben, freigeben, ändern, Senden gesperrt, neu freigeben, senden, eingereicht. Dazu
  Portalpaket einreichen; axe ohne Befund auf allen neuen Seiten, hell und dunkel, Handy und Desktop.
