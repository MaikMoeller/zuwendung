# Gestaltung von Zuwendung

Regeln für alles, was man in Zuwendung sieht und bedient, für Menschen und Agenten. Bei Widerspruch gilt diese Datei.
Die Werte der Tokens stehen in `packages/ui/src/styles.css`, nicht doppelt hier. Grundlage ist die Vorlage der
[Werkbank](https://github.com/Speicherstadt/werkbank). Eine neue Gestaltungsregel kommt im selben Pull Request hierher.

## Grundsätze

- **Betriebsmodus Operate:** ein Arbeitswerkzeug für kleine Vereine. Überblick, Genauigkeit und Ruhe gehen vor Schmuck.
- **Der nächste Schritt zuerst:** Übersicht, Treffer und Akte zeigen ohne Scrollen, was als Nächstes zu tun ist.
- **Handy kurz, PC lang:** Am Handy sind Nachsehen, Erfassen, Entscheiden und Freigeben die kürzesten Wege. Lange
  Texte, Importe und Stammdaten sind für den PC ausgelegt, am Handy aber vollständig bedienbar.
- **Eine Hauptaktion je Ansicht**, gefüllt (`primary`). Alles andere ist umrandet oder schlicht. Aktionen in Zeilen sind
  nie gefüllt.
- **Ruhig und dicht:** keine Verläufe, Schatten nur an schwebenden Flächen.
- **Nichts springt:** Laden ersetzt keinen vorhandenen Inhalt, Schaltflächen behalten beim Klick ihre Breite.
- **Ehrlich:** Eine fehlende Angabe heißt „unklar“. Ohne geprüfte Bedingungen steht „Passung noch nicht geprüft“, keine
  Null. Ein Abschnitt ohne offene Punkte heißt „Nichts offen“, nicht „fertig“.

## Farben und Tokens

Die Oberfläche nutzt Tailwind 4. Farben kommen nur aus CSS-Variablen, nie als Farbwert in einer Komponente. Ein Status steht immer als Text da, Farbe und
Symbol kommen dazu. Hell und dunkel folgen der Einstellung des Geräts.

| Token | Wofür |
| --- | --- |
| `--background`, `--sidebar`, `--muted` | Seite, Seitenleiste, ruhige Flächen |
| `--foreground`, `--muted-foreground` | Text und Nebentext |
| `--border`, `--control-border` | Trennlinien, Rahmen von Bedienelementen |
| `--primary`, `--primary-foreground`, `--link` | Hauptaktion, Text darauf, Links |
| `--tint`, `--accent-surface` | nächster Schritt und aktive Navigation, Hover und neutrale Statuszeichen |
| `--success`, `--warning`, `--danger`, `--info`, je mit `-surface` | erfüllt, unklar oder offen, Fehler und überfällig, eingereicht |
| `--logo-surface` | Fläche hinter dem Logo des Vereins, im dunklen Modus hell |
| `--logo-filter` | CSS-Filter für das Logo, neutral `none` |
| `--font-body`, `--font-heading`, `--font-code` | Text, Seitentitel und App-Name, Kennungen |

### Eigenes Aussehen je Instanz

Betreiber können Tokens und Schriften über einen Ordner auf dem Server überschreiben (`docs/betrieb.md`). Ohne diesen
Ordner sieht die App neutral aus und funktioniert vollständig. Komponenten setzen kein bestimmtes Aussehen voraus:
Jede Farbe und Schrift, die änderbar sein soll, ist ein Token. Die neutralen Werte liegen in einer CSS-Ebene, damit
eigene Werte ohne Ebene immer gewinnen. Ein eigenes Aussehen ändert keine Texte, Maße oder Abläufe
und hält dieselben Kontraste ein. Das Logo des Vereins steht in den Vereinsdaten und ersetzt das neutrale Zeichen.
Die App zeigt es nur als `<img>` auf `--logo-surface`, nie als Teil der Seite.

## Typografie, Icons und Maße

- **Geist** für Text, **Geist Mono** für Kennungen und Codes, beide selbst ausgeliefert. Zahlen in Listen und Tabellen
  mit `tabular-nums`, Beträge rechtsbündig.
- **Skala:** 12/16 Meta, 14/20 Text, Listen und Knöpfe, 16/24 Abschnitt und nächster Schritt, 22/28 Seitentitel.
  Eingaben haben am Handy 16 px, sonst vergrößert iOS die Seite. Knöpfe und Beschriftungen sind mittelfett, Titel halbfett.
- **Dichte:** Bedienelemente nutzen `min-h-tap`, Zeilen `min-h-row`. Mit dem Finger sind das 44 und 56 px, mit der Maus
  ab 768 px Breite 36 und 44 px. Feste Höhen dafür gibt es nicht.
- **Raster:** 4, 8, 12, 16, 24, 32, 48 px. Radius 6 für Zeichen, 8 für Bedienelemente, 12 für Karten und Dialoge.
- **Icons** aus `lucide`, einheitliche Strichstärke, mit `aria-hidden` neben Text oder mit Namen am Knopf.
- Satzschreibung, keine Großbuchstaben als Stilmittel. Zahl und Einheit trennt ein geschütztes Leerzeichen.
- Namen und Adressen können lang sein und brechen um. Sie machen nie die Seite breiter.

## Aufbau und Bildschirmgrößen

- **Handy (unter 768 px):** Kopf höchstens 64 px. Unten bleibt die Tab-Leiste mit Übersicht, Treffer, Akten, Fristen und
  Mehr stehen und beachtet den sicheren Bereich des Geräts. Unterseiten haben oben links einen Link zurück.
- **PC (ab 768 px):** gruppierte Seitenleiste links, Titel links und Hauptaktion rechts. Auf Detailseiten stehen die
  Eckdaten bei genug Breite rechts.
- **Listen** sind am Handy Zeilen mit Name, Frist und Status, am PC bei mehreren Spalten Tabellen. Breite Tabellen
  scrollen im eigenen Rahmen. Statusfilter und Personenfilter stehen in der URL.
- **Zustände:** Jede Ansicht hat einen Zustand für Laden, Leer mit nächstem Schritt, kein Ergebnis im Filter und Fehler
  mit Ursache und „Erneut versuchen“, ohne interne Details. Bei Seitenwechsel passen Dokumenttitel und Fokus.

### Die wichtigsten Seiten

- **Übersicht:** „Zu erledigen“ mit Überfälligem zuerst, dann neue Treffer und laufende Akten. „Erfassen“ öffnet die
  Auswahl für Beleg, Notiz, Frist oder Aufgabe, Treffer und Akte.
- **Treffer:** „Verfolgen“ und „Ablehnen“ stehen zusammen über den Reitern. Unklare Bedingungen kommen vor erfüllten.
  Frist, Förderhöhe, Quelle und Prüfdatum stehen zusammen. Lehnt der Server das Verfolgen ab, nennt das Formular die
  laufenden Akten oder die Ausschlussgründe mit Fundstelle und behält alle Eingaben.
- **Akte:** Status und nächster Schritt stehen über den Reitern. Bewilligte Akten haben einen eigenen Bereich für
  Bescheid, Pflichten, Kostenplan und Zuordnungen. Die Passung ist hier nur zum Lesen.
- **Fristen:** alles Offene nach Datum, mit Art und Akte. „Eigener Termin“ und „Frist des Fördergebers“ sind immer benannt.
  Darunter steht, ob Mails und Kalender aus, in Ordnung oder gestört sind.
- **Antrag:** oben die offenen Punkte mit Sprung zur Stelle, darunter die Abschnitte mit Status. Am Handy ist jeder
  Abschnitt eine eigene Ansicht, am PC steht die Abschnittsleiste links.

## Komponenten und Vorlagen

Komponenten liegen in `packages/ui` und nutzen zuerst native Elemente (`<dialog>`, `<select>`, `input type="date"`). Übernommenes
steht mit Herkunft in `NOTICE`.

- **Formulare** öffnen sich erst auf Tippen, an der Stelle des Eintrags. Ausnahme sind Seiten, die nur aus einem Formular
  bestehen. Jedes Feld hat eine sichtbare Beschriftung, der Fehler steht am Feld und ist damit verknüpft. Beträge gibt
  man in Euro ein.
- **Eingaben gehen nicht verloren:** Bei einem Konflikt lädt die Seite den neuen Stand, Getipptes bleibt stehen. Die
  Meldung verlinkt auf den aktuellen Eintrag in einem neuen Tab. Wer mit ungespeicherten Eingaben
  wegwill oder abbricht, wird gefragt.
- **Laufendes Speichern:** Solange gespeichert wird, ist „Abbrechen“ gesperrt, denn die Änderung ist schon unterwegs.
  Wechselt die Seite danach, sind auch die Felder so lange gesperrt.
- **Reiter** sind Links mit eigener Adresse.
- **Menü „…“** enthält nur seltene Aktionen. Freigabe, Warnungen und der nächste Schritt stehen nie darin.
- **Löschen, Verwerfen, Entknüpfen und Zurücknehmen** fragen nach und nennen die Folge. Braucht es einen Grund,
  steht die Folge direkt am Feld, noch vor der Schaltfläche.
- **Antrag und Bericht** zeigen am PC ohne Auswahl den Abschnitt „Prüfen und freigeben“, am Handy die Liste der Abschnitte.
- **Bestätigungen** stehen am Ort der Handlung und verschwinden nicht von selbst.
- **Gesperrte Schaltflächen** bleiben fokussierbar und nennen den Grund.

### Freigeben und Senden

- Die Prüfansicht zeigt genau die Fassung, die freigegeben wird, mit Empfänger, Betreff und allen Anlagen.
- Freigeben und Senden sind zwei Schritte. Die Freigabe sagt, dass noch nichts gesendet wird. Vor dem Senden zeigt eine
  Rückfrage Empfänger und Betreff.
- Erlischt die Freigabe durch eine Änderung, sagt eine Meldung das deutlich.
- Ein unklarer Versand bleibt sichtbar, bis jemand „angekommen“ oder „nicht angekommen“ wählt.
- Im Pflichtenabgleich entscheidet man jede Pflicht einzeln. Datum und Fundstelle aus dem Bescheid sind nie vorausgefüllt.

## Sprache

Texte duzen, sind kurz und nennen Handlung und Gegenstand: „Antrag öffnen“ statt „Weiter“. Derselbe Vorgang heißt überall
gleich. Fehlermeldungen sagen, was passiert ist und was man tun kann. Keine Gedankenstriche.

## Barrierefreiheit und Bewegung

- Kontrast nach WCAG AA, hell und dunkel: 4,5:1 für Text, 3:1 für Bedienelemente.
- Berührungsziele am Handy und auf Tablets mindestens 44 mal 44 px. Bei 360 px Breite scrollt keine Seite waagerecht.
- Alles ist per Tastatur bedienbar, der Fokus ist immer sichtbar. Dialoge halten den Fokus, schließen mit Escape und
  geben ihn zurück. Meldungen werden für Screenreader angesagt.
- `prefers-reduced-motion` wird beachtet, nichts wächst beim Überfahren.

## Testdaten und Screenshots

Nur erfundene Daten und das neutrale Aussehen, in hell und dunkel, mit mindestens einem sehr langen Namen.
