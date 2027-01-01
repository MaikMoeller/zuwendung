# Paket 11: Gestaltung, Grundlage

## Ziel

Zuwendung bekommt eine gemeinsame Gestaltung nach dem Maßstab der Speicherstadt. Navigation, Übersicht und Listen wirken
am Handy und am PC wie ein fertiges Produkt und zeigen schnell, was als Nächstes zu tun ist. Die übrigen Seiten
funktionieren im neuen Rahmen unverändert weiter und folgen in Paket 12.

## Entscheidungen des Maintainers (01.01.2027)

- Am Handy nachsehen, erfassen, entscheiden und freigeben. Schreiben, importieren und pflegen vor allem am PC. Alles geht
  auf beiden.
- Tailwind 4, Bausteine nach dem Vorbild von Soll in `packages/ui`, Geist, Icons aus `lucide`.
- Jede Instanz kann Farben und Schriften über einen Ordner auf dem Server ändern. Repo und Image bleiben neutral.
- Nur die Oberfläche ändert sich. Datenmodell, API, Rechte, Warnungen und Rückfragen bleiben, wie sie sind.

## Vorgaben

- T-01: Tailwind 4 ist eingebunden, neue Bausteine und umgebaute Seiten nutzen es.
- O-01: Gemeinsame Bausteine liegen in `packages/ui` und werden von dort benutzt.
- O-02: Die App liefert Geist und Geist Mono selbst aus.
- O-03: Symbole kommen aus `lucide`.
- O-04: `DESIGN.md` beschreibt den freigegebenen Entwurf.
- O-05: Der Pull Request zeigt Bilder bei 390 und 1280 px, hell und dunkel, mit erfundenen Daten.

## Umfang

### Grundlage

- `DESIGN.md` nach dem freigegebenen Entwurf ersetzen.
- Neues Workspace-Paket `packages/ui` mit Tokens, Tailwind-Zuordnung und Bausteinen: Button und Link als Button,
  Statuszeichen, Icon, Dialog, Feld mit Hinweis und Fehler, Liste, Seitenkopf, Zustände für leer, Laden und Fehler.
  Nur was dieses Paket benutzt. Übernommenes aus Soll kürzen, Herkunft in `NOTICE`.
- Neutrale Tokens liegen in einer CSS-Ebene, Tailwind verweist per `@theme inline` auf Variablen, auch bei Schriften.
- Alte Regeln für noch nicht umgebaute Seiten stehen getrennt und nutzen dieselben Tokens. Paket 12 löscht sie.
- Geist und Geist Mono liefert die App selbst aus. Ihre Lizenzen stehen auch in den Lizenztexten des Images.
- Neue Abhängigkeiten nur: `tailwindcss`, `@tailwindcss/vite`, `lucide` und die beiden Schriftpakete, feste Versionen.
  `Containerfile`, Typprüfung und Lizenzskript kennen das neue Paket.

### Rahmen

- Unter 768 px ein Kopf bis 64 px und unten die Tab-Leiste: Übersicht, Treffer, Akten, Fristen, Mehr. „Mehr“ ist eine
  eigene Seite `/mehr` mit allen übrigen Bereichen, Abmelden und Rechtlichem.
- Ab 768 px eine gruppierte Seitenleiste mit allen Bereichen: Hauptbereiche, „Förderung finden“ (Suche, Ideen,
  Fördergeber), „Verein“ (Vereinsdaten, Vereinsunterlagen, Zahlungen und Belege), „Verwaltung“ (Personen, Zugänge), unten
  Abmelden und Rechtliches.
- Ohne Anmeldung nur App-Name, Inhalt und Rechtliches. Sprunglink, Fokus und Dokumenttitel stimmen bei jedem
  Seitenwechsel. Fehlerseite mit „Erneut versuchen“.

### Übersicht und Listen

- Übersicht: „Zu erledigen“ mit Überfälligem zuerst, neue Treffer, laufende Akten. Eigene Termine und Fristen des
  Fördergebers sind benannt. Aufgaben lassen sich direkt abhaken, über den vorhandenen Aufruf.
- „Erfassen“ öffnet eine Auswahl: Beleg, Notiz, Frist oder Aufgabe, Treffer, Akte. Wo ein Ziel nötig ist, führt sie zur
  Auswahl der Buchung oder Akte.
- Treffer und Akten als kompakte Zeilen, ab genug Breite als Tabelle. Statusfilter bleibt in der URL. Bedingungen ohne
  Bewertung heißen „Passung noch nicht geprüft“. Quelle und Prüfdatum stehen nur noch im Detail.
- Fristen: Überfälliges zuerst, Personenfilter in der URL, Status von Mails und Kalender bleibt.

### Eigenes Aussehen je Instanz

- `ZUWENDUNG_SKIN_DIR` zeigt auf einen Ordner mit `skin.css` und Schriften. Leer heißt neutral.
- `index.html` bindet immer `/skin/skin.css` ein. Ohne Ordner antwortet der Server mit leerem CSS.
- Der Server liest beim Start nur `skin.css` und `*.woff2` direkt aus dem Ordner, nur echte Dateien, keine Verweise nach
  außen, mit Grenzen für Größe und Anzahl. Fehlt `skin.css` oder ist der Ordner nicht lesbar, startet er mit klarer
  Meldung nicht. Ausgeliefert werden nur diese eingelesenen Namen, mit richtigem Typ, `nosniff` und `no-cache`.
- `docs/betrieb.md` beschreibt Variable, Ordner nur lesbar eingebunden, Token-Liste und die Pflicht zu genug Kontrast. Das
  Beispiel nutzt erfundene Farben. Dort und in Auftrag 09 den Stand des Image-Pakets auf öffentlich berichtigen.

## Nicht in diesem Paket

Trefferdetail, Akte, Antrag, Bericht, Verein, Logo und alle weiteren Seiten, außer dass sie im neuen Rahmen heil bleiben.
Umschalter für hell und dunkel, Paginierung, neue API-Wege.

## Abnahme

- `bun run check` und `bun run e2e` sind grün, nichts übersprungen oder abgeschwächt. Jeder geänderte Ablauf im Test ist
  gleichwertig und im Bericht begründet.
- Tests belegen zuerst fehlschlagend: Überfälliges in „Zu erledigen“, Pfadausbruch und fremde Dateitypen beim eigenen
  Aussehen, leeres CSS ohne Ordner, ein Token aus `skin.css` gewinnt im gebauten Stand, hell und dunkel.
- E2E: kein waagerechter Überlauf bei 360 px auf allen Seiten, auch mit Namen von 120 Zeichen. Ziele in Rahmen, Übersicht
  und Listen mindestens 44 px. Kopf bis 64 px. „Zu erledigen“ bei 390 x 844 ohne Scrollen sichtbar. Bedienung per
  Tastatur. axe ohne Befund, hell und dunkel, Handy und PC.
- Alle bisherigen Seiten sind über die Navigation erreichbar.
- `bun scripts/licenses.ts` enthält Geist, Geist Mono und `lucide`.
