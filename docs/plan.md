# Plan

## Ablauf

1. **Treffer:** Ein Suchlauf legt Programme mit Quelle, Frist, Höhe und Begründung an. Doppelte werden erkannt.
2. **Entscheidung:** Der Vorstand verfolgt einen Treffer oder lehnt ihn mit Grund ab.
3. **Antrag:** Akte mit Anforderungen, Texten, Kostenplan und Anlagen. Offene Fragen stehen sichtbar dabei.
4. **Freigabe und Versand:** Eine Person gibt genau eine Fassung frei. Ändert sich Text oder Anlage, erlischt die
   Freigabe. Versand per E-Mail aus der App oder als Portalpaket mit Texten je Feld.
5. **Begleitung:** Bescheid, Auflagen, Zahlungen, Fristen und Aufgaben, mit Erinnerung per E-Mail.
6. **Bericht:** Tätigkeitsbericht, Belegliste und Verwendungsnachweis als PDF, wieder mit Freigabe.

## Pakete

1. Grundgerüst: Anmeldung, Datenmodell, CI ([Auftrag](pakete/01-grundgeruest.md))
2. Treffer und Akten in der Oberfläche ([Auftrag](pakete/02-treffer-und-akten.md))
3. MCP mit getrennten Rechten für Suche und Schreiben ([Auftrag](pakete/03-mcp.md))
4. Antrag, Freigabe, Versand, Portalpaket ([Auftrag](pakete/04-antrag-versand.md))
5. Fristen, Aufgaben, E-Mails ([Auftrag](pakete/05-fristen-aufgaben-emails.md))
6. CSV-Import, Belege, Bericht als PDF ([Auftrag](pakete/06-belege-berichte.md))
7. Vereinsprofil, Projektideen, Fördergeberverzeichnis und Passung ([Auftrag](pakete/07-profil-passung.md))
8. Suchlauf und Skills für Suche, Antrag, Portal und Bericht ([Auftrag](pakete/08-suchlauf.md))
9. Betrieb mit Backup ([Auftrag](pakete/09-betrieb.md))
10. Automatischer Suchlauf auf dem Server mit Zeitplan, eigenem Benutzer und Token ([Vorgaben](pakete/10-suchlauf-server.md)).
    Der ausführliche Auftrag folgt vor der Umsetzung.
11. Gestaltung, Grundlage: Rahmen, Übersicht und Listen ([Auftrag](pakete/11-gestaltung-grundlage.md))
12. Gestaltung der übrigen Seiten, mit Logo des Vereins ([Auftrag](pakete/12-gestaltung-seiten.md))
13. Anschluss an die gemeinsamen [Grundlagen](https://github.com/MaikMoeller/grundlagen) ([Auftrag](pakete/13-grundlagen.md))
14. Zustandscheck mit live und ready ([Auftrag](pakete/14-zustandscheck.md))
15. Daten laden mit TanStack Query ([Auftrag](pakete/15-tanstack-query.md))
16. Arbeits-Skills für Prüfung und Fehlersuche ([Auftrag](pakete/16-werkbank-skills.md))
17. Abnahme mit einer echten Förderung ([Auftrag](pakete/17-abnahme.md))
18. EU und Stiftungssuche ([Auftrag](pakete/18-suchquellen.md))

Den Stand jeder Vorgabe zeigt die [Übernahmeliste](uebernahme.md).

Nicht in der ersten Fassung: einzelne Großspender, Telegram, eigene KI in der App, Formulare von Behörden, EU-Pauschalen.

## Förderungen finden und verfolgen

Stand der Planung vom 31.12.2026. Die Umsetzung erfolgt jeweils im genannten Paket.

### Paket 5 und 6

- Paket 5 bündelt neue Treffer und Fristen der nächsten drei Monate in einer Wochenmail. Ein Vereinskalender
  und Hinweise auf Friständerungen ergänzen die Erinnerungen. Automatische Änderungen aus der Suche kommen ab Paket 8.
- Paket 6 ordnet Berichts- und Nachweispflichten den Belegen und Berichten zu. Ab Paket 7 werden diese Pflichten
  schon bei der Förderprüfung erfasst und nach Bewilligung mit dem Bescheid abgeglichen. Bestätigte Termine
  fließen in die Fristen aus Paket 5 ein.

### Paket 7

Der Vorstand kann von einer Idee zu geeigneten Programmen wechseln, zu einem Programm passende Ideen sehen
und je Fördergeber frühere Anträge, Bewilligungen und offene Pflichten nachvollziehen.

- Das Vereinsprofil enthält Rechtsform, Sitz, Wirkungsgebiet, Satzungszwecke, Tätigkeiten, Zielgruppen,
  bisherige Projekte und Nachweise der Gemeinnützigkeit. Beim Profil und bei Projektideen wird festgelegt,
  welche Angaben öffentlich sein dürfen.
- Projektideen bestehen unabhängig vom Antrag. Sie beschreiben Problem, Ziel, Zielgruppe, Maßnahmen,
  Projektort, Zeitraum, Kosten, Finanzierungsbedarf und zugehörige Satzungszwecke.
- Das Fördergeberverzeichnis verbindet Programme, Originalquellen, Fördergebiete, Schwerpunkte, Ansprechpartner,
  bisherige Kontakte und Förderbeziehungen. Je Quelle sind letzte und nächste Prüfung sichtbar.
- Pro Programm werden Förderart, Quote, Eigenanteil, förderfähige Kosten, Fristart, möglicher Beginn vor
  Bewilligung, Unterlagen, Berichtspflichten und Aufwand von 1 bis 5 erfasst.
- Jedes Kriterium erhält eine Fundstelle und die Bewertung „erfüllt“, „unklar“ oder „nicht erfüllt“.
  Die Priorisierung nennt Gründe und Ausschlusskriterien. Es gibt keine geschätzte Erfolgsquote.
  Beim Verfolgen werden Unklarheiten zu offenen Fragen. Die Akte gleicht erforderliche Unterlagen
  mit vorhandenen Nachweisen und deren Gültigkeit ab.
- Der Suchzugang erhält nur die für die Suche freigegebenen öffentlichen Profil- und Projektdaten und
  öffentlichen Quellen. Akten, interne Kontakte und Dokumente bleiben gesperrt.

### Paket 8

1. Öffentliche Datenbanken nach Prüfung von Lizenz und Quellenangabe anbinden. Mit dem Bundesexport beginnen.
   Bekannte Fördergeber nach Prüfrhythmus auf Änderungen prüfen. Monatlich je Idee neue Quellen suchen.
   Newsletter liefern ergänzende Hinweise. DSEE, Reflecta und die Stiftungssuche bleiben manuelle Recherchehilfen ohne Import.
2. Nach Fördergebiet, Antragsberechtigung und Themen vorfiltern. Fehlende Angaben bleiben offen.
   Neue und geänderte Programme mit Profil und Ideen abgleichen, Dubletten zusammenführen und Angaben
   beim Fördergeber prüfen. Nur geprüfte Treffer mit Originalquelle, Prüfdatum und Begründung vorstellen.
3. Bei Änderungen an Profil, Ideen oder Bedingungen die Passung neu bewerten. Frühere Förderbeziehungen und
   Ablehnungsgründe intern berücksichtigen, ohne dafür Aktenzugriff an die Suche zu vergeben.
   Geänderte Fristen melden und neue Treffer in die Wochenmail aufnehmen.
4. Der Antragsskill prüft den Entwurf vor der Freigabe gegen die belegten Anforderungen und erstellt
   eine Aufgabenliste. Freigabe und Versand bleiben beim angemeldeten Menschen.

Für die Abnahme mit erfundenen Daten alle drei Einstiege aus Paket 7, eine geänderte Frist, eine Dublette,
ein ungeklärtes Kriterium und die Zugriffsgrenzen des Suchlaufs prüfen.
