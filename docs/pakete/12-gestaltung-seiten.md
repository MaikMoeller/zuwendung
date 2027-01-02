# Paket 12: Gestaltung, übrige Seiten

## Ziel

Nach Rahmen, Übersicht und Listen (Paket 11) bekommen alle übrigen Seiten die Gestaltung aus `DESIGN.md`. Treffer, Akte
und Antrag zeigen ohne Suchen, was als Nächstes zu tun ist. Der Verein kann sein Logo hinterlegen. Danach gibt es keine
alten Gestaltungsregeln mehr.

## Entscheidungen des Maintainers (01.01.2027)

- Der Entwurf für Treffer, Akte, Antrag und „Mehr“ ist freigegeben. Seine Regeln stehen in `DESIGN.md`.
- Am Handy sind Nachsehen, Erfassen, Entscheiden und Freigeben die kürzesten Wege. Alles andere geht dort auch.
- Das Logo ist ein eigenes Feld in den Vereinsdaten, nur als SVG, damit es wenig Platz braucht. Eine Umwandlung aus
  anderen Formaten gibt es nicht.
- Datenmodell, API und Rechte bleiben gleich. Einzige Ausnahme ist das Logo.
- Nachtrag vom 02.01.2027: Die Auslieferung des Logos erlaubt eingebettete Stile, weil manche Browser sonst Farben
  weglassen könnten. Der Link „Antrag öffnen“ bleibt auch bei Akten, deren Antrag außerhalb der App läuft.

## Vorgaben

- T-01, O-01, O-03: Auch diese Seiten nutzen Tailwind, die Bausteine aus `packages/ui` und Symbole aus `lucide`.
- O-04: Ändert sich beim Bauen eine Gestaltungsregel, ändert sich `DESIGN.md` mit.
- O-05: Der Pull Request zeigt Bilder bei 390 und 1280 px, hell und dunkel, mit erfundenen Daten.
- V-03, V-04, V-05, V-28, V-30, V-39: Alle Vorgaben zu Freigabe und Versand aus Paket 4 und 6 gelten unverändert.
  Warnungen und Bestätigungen werden weder versteckt noch abgekürzt.
- V-58: Das Logo des Vereins ersetzt das neutrale Zeichen. Nur geprüftes SVG, nur mit Sitzung, nur als Bild.

## Umfang

Gebaut wird in dieser Reihenfolge, jeder Teil mit eigenen Commits und grünen Tests.

### 1. Bausteine

- Reiter als Links mit eigener Adresse, Menü „…“, Rückfrage im Dialog, aufklappendes Formular, Karte für den nächsten
  Schritt. Nur was mindestens eine Seite nutzt.
- Ungespeicherte Eingaben überstehen den Wechsel des Reiters oder der Wechsel fragt nach. Dieser Schutz gilt jetzt auch
  für `/treffer/neu` und `/akten/neu`.
- Speichern zeigt „Speichert …“, ohne dass die Schaltfläche ihre Breite ändert. Ein falscher Betrag meldet sich am Feld.

### 2. Treffer

- Oben Name, Frist, Förderhöhe und eine Karte mit „Verfolgen“ und „Ablehnen“ zusammen. Lehnt der Server ab, nennt das
  Formular laufende Akten oder Ausschlussgründe mit Fundstelle und behält die Eingaben.
- Reiter: Passung, Angaben, Unterlagen, Verlauf. Unklare Bedingungen stehen vor erfüllten. Vorschläge aus der Suche und
  der KI bleiben als solche erkennbar, offene Änderungsvorschläge stehen über den Reitern.

### 3. Akte

- Status und nächster Schritt stehen immer über den Reitern: Überblick, Angaben, Passung, Verlauf. Bewilligte und
  abgeschlossene Akten haben zusätzlich Bescheid, Pflichten, Kostenplan und Zuordnungen.
- Termine, Aufgaben und Notiz stehen im Überblick und sind dort direkt zu bearbeiten. Die Passung ist nur zum Lesen.
- Der nächste Schritt kommt nur aus gespeicherten Angaben. Gibt es keinen, steht das da.
- Externe Akten sind benannt, ihr nächster Schritt führt nicht in den Antrag. Der Link zum Antrag bleibt bei den
  Eckdaten, denn auch von Hand erfasste Akten konnten schon bisher einen Antrag bekommen.

### 4. Antrag und Bericht

- Oben die offenen Punkte mit Sprung zur Stelle, dann die Abschnitte mit ehrlichem Stand. Am PC steht die Abschnittsliste
  links, am Handy ist jeder Abschnitt eine eigene Ansicht. Der Bericht nutzt denselben Aufbau.
- „Prüfen und freigeben“ zeigt genau die Fassung, die freigegeben wird, mit Empfänger, Betreff und allen Anlagen. Ist die
  Freigabe gesperrt, steht der Grund dabei. Die Freigabe sagt, dass noch nichts gesendet wird.
- Versand, unklarer Versand, Portal und Post behalten jeden Zustand aus Paket 4. Ein doppelter Link zurück entfällt.

### 5. Verein mit Logo

- Die Seite heißt überall „Vereinsdaten“. Felder zeigen Wert und Freigabe, das Formular öffnet erst auf Tippen.
- Logo: eine Migration mit einer kleinen Tabelle, drei Wege zum Ansehen, Setzen und Entfernen, nur mit Sitzung und mit
  Eintrag im Protokoll. Kein Zugriff über MCP oder API-Token.
- Der Server nimmt nur SVG bis 200 KB an. Skripte, Ereignis-Attribute, eingebettetes HTML, Verweise auf andere Adressen,
  DTD und Entities lehnt er mit klarer Meldung ab, er bereinigt nichts still. Ausgeliefert wird mit festem Typ,
  `nosniff` und einer CSP, die alles außer den geprüften Stilen in der Datei verbietet. Ohne diese Ausnahme können
  Browser die Farben vieler Logos weglassen. Die App zeigt das Logo nur als `<img>`.
- Das Logo ersetzt das neutrale Zeichen in Kopf und Seitenleiste. Dunkel liegt es auf einer hellen Fläche, das ist ein
  Token. Anträge, Berichte und E-Mails ändern sich nicht.
- Das Formular sagt, dass nur SVG geht und wer es meist hat: die Person, die das Logo gestaltet hat.

### 6. Alle übrigen Seiten

- Suche, Ideen, Fördergeber, Zahlungen und Belege, Vereinsunterlagen, Personen, Zugänge, neuer Treffer, neue Akte,
  Anmelden, Einrichtung, Einladung und Rechtliches.
- Formulare öffnen erst auf Tippen, außer auf Seiten, die nur aus einem Formular bestehen.
- Neue Rückfragen mit genannter Folge: Passkey entfernen, Verknüpfung lösen, Nachweis-Markierung entfernen, Freigabe
  zurückziehen, Akte abschließen.
- `apps/web/src/legacy.css` ist gelöscht.

## Nicht in diesem Paket

Umschalter für hell und dunkel, Paginierung, TanStack Query (Paket 15), Logo in Anträgen und Berichten, weitere
Änderungen an Datenmodell oder API.

## Abnahme

- `bun run check` und `bun run e2e` sind grün, nichts übersprungen oder abgeschwächt. Jeder geänderte Ablauf im Test ist
  gleichwertig und im Bericht begründet.
- Jede Seite und jede Aktion von vorher ist noch da. Die Liste dafür entsteht vor dem Umbau und ist am Ende abgehakt.
- Tests belegen zuerst fehlschlagend: gefährliche SVG, Größe, fehlende Sitzung, Zugriff mit API-Token und Auslieferung
  des Logos; nächster Schritt je Status der Akte; Schutz der Eingaben beim Wechsel des Reiters; jede neue Rückfrage.
- E2E: Nächster Schritt auf Treffer und Akte bei 390 x 844 ohne Scrollen. Kein waagerechter Überlauf bei 360 px, auch mit
  Namen von 120 Zeichen. Ziele am Handy mindestens 44 px. Kein offenes Formular beim Öffnen einer Seite, außer bei reinen
  Formularseiten. Bedienung per Tastatur. axe ohne Befund, hell und dunkel, Handy und PC.
- Die Tests zu Freigabe, Versand und unklarem Versand prüfen dieselben Zusagen wie vorher.
