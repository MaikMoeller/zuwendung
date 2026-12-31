# Paket 2: Treffer und Akten in der Oberfläche

## Ziel

Der Vorstand legt Treffer an, bearbeitet sie und entscheidet darüber. Ein verfolgter Treffer wird zur Akte, ein
abgelehnter behält seinen Grund. Laufende Förderungen lassen sich als Akte von Hand aufnehmen.

## Entscheidungen des Maintainers (31.12.2026)

- Treffer lassen sich von Hand anlegen und bearbeiten, solange sie neu sind.
- Eine Ablehnung ist zurücknehmbar (`abgelehnt` zu `neu`). Der alte Grund bleibt im Protokoll.
- Ein Entwurf lässt sich mit Grund verwerfen und wieder in den Entwurf holen. Neuer Status `verworfen`.
- Akten von Hand starten wahlweise als Entwurf, eingereicht oder bewilligt. Die Oberfläche weist darauf hin, dass der
  Antrag außerhalb der App lief.
- Eine Akte zeigt Angaben zur Förderung, Quelle, Prüfdatum, Stand, Notizen und Verlauf. Mehr kommt in Paket 4 und 5.
- Die Förderhöhe hat „von“ und „bis“, beide einzeln möglich. „Unklar“ bleibt eigener Zustand.

## Umfang

**Regeln in `packages/foerderung`** (reine Funktionen mit Tests)

- Übergänge wie oben ergänzen. Erkennung von Doppelten über normalisierte Quelle (Groß- und Kleinschreibung des Hosts,
  Fragment, `utm_*`, Schrägstrich am Ende) oder gleichen Namen und Geber. Andere Query-Parameter bleiben erhalten.
- Eurobeträge aus deutscher Eingabe („10.000“, „1.234,56“) ohne Floats in Cent, Mehrdeutiges wird abgewiesen.

**Datenbank** (neue Migrationen, bestehende bleiben unverändert)

- Treffer: `von` und `bis` in Cent statt eines Betrags, bekannt heißt mindestens ein Wert, `von` höchstens `bis`. Ein
  alter Einzelbetrag wird zu beiden Werten. Prüfdatum als Kalendertag. Art als feste Liste: Stiftung, Lotterie, Kommune,
  Land, Bund, EU, Unternehmen, Sonstiges.
- Akte: eigene Kopie der Angaben des Treffers, dazu Notizen, Grund beim Verwerfen, Kennzeichen für Anträge außerhalb der
  App. Bei Akten von Hand dürfen Quelle und Prüfdatum fehlen, das wird sichtbar als „ohne Quelle“ angezeigt.
- Protokoll: optionale Einzelheiten als JSON. Die Trigger bleiben wirksam. Für Notizen wird nur vermerkt, dass sie
  geändert wurden, nie der Inhalt, weil sich das Protokoll nicht löschen lässt.
- Treffer und Akte haben eine Versionsnummer. Bestehende Zeilen samt Verknüpfung überstehen die Migration.

**API** (nur mit Sitzung, Eingaben mit Zod, Änderung und Protokoll in derselben Transaktion)

- Treffer: Liste, Einzelansicht, anlegen, ändern (nur `neu`), verfolgen, ablehnen, Ablehnung zurücknehmen.
- Akten: Liste, Einzelansicht mit Verlauf, von Hand anlegen, Angaben und Notizen ändern, verwerfen, zurückholen. Bei
  Akten von Hand zusätzlich `eingereicht` zu `bewilligt` oder `abgelehnt` und `bewilligt` zu `abgeschlossen`.
- `entwurf` zu `eingereicht` ist über keine Route erreichbar. Das kommt mit Freigabe und Versand in Paket 4.
- Verfolgen legt genau eine Akte an. Eine veraltete Version ergibt 409 und überschreibt nichts.
- Beim Anlegen werden Treffer und Akten von Hand untereinander auf doppelte Einträge geprüft. Aus Treffern erzeugte
  Akten erscheinen dabei nicht als zusätzliche Fundstelle. Ein möglicher Doppelter ergibt 409 mit den Fundstellen
  und ihrer Zuordnung als Treffer oder Akte. Erst eine ausdrückliche Bestätigung legt trotzdem an.
- Quellen sind nur `http` und `https`.

**Oberfläche** (Deutsch und Englisch, hell und dunkel, Handy und Desktop)

- `/treffer`, `/treffer/neu`, `/treffer/$id`, `/akten`, `/akten/neu`, `/akten/$id`. Listen nach Status filterbar, der
  Filter steht in der URL. Standard sind neue Treffer und laufende Akten, sortiert nach Frist, unklare Fristen am Ende.
- Unklare Angaben, abgelaufene Fristen (Zeitzone Europe/Berlin) und fehlende Quellen stehen als Text da, nicht nur als
  Farbe. Neben Frist und Höhe stehen Quelle und Prüfdatum.
- Bei einem Konflikt bleibt die Eingabe erhalten und die Meldung sagt, was zu tun ist.
- Startseite: Zahl der neuen Treffer, laufende Akten und die nächsten Fristen. Leere Listen sagen, wie es losgeht.
- Ohne Sitzung führt jede nicht öffentliche Seite zur Anmeldung.

## Nicht in diesem Paket

MCP, Antragstexte, Anforderungen, Kostenplan, Anlagen, Freigabe, Versand, Aufgaben, Erinnerungen, Import, Löschen.

## Abnahme

- `bun run check`, `bunx checks` und `bun run e2e` sind grün, nichts übersprungen.
- E2E: Treffer anlegen, bearbeiten, ablehnen, zurücknehmen, verfolgen und als Akte öffnen; Akte verwerfen und zurückholen;
  laufende Förderung von Hand aufnehmen; Doppelter wird gemeldet; axe ohne Befund auf jeder Seite.
- Tests belegen: Migration mit gefüllter Datenbank, 401 ohne Sitzung auf jeder neuen Route, keine Route führt zu
  `entwurf` nach `eingereicht`, zweimal Verfolgen ergibt eine Akte, veraltete Version ergibt 409, jede Änderung steht
  im Protokoll, ein Fehler beim Protokollieren macht die Änderung rückgängig.
