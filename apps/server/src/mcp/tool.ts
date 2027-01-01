import type { StandardSchemaWithJSON } from "@modelcontextprotocol/server";

export const guidance = {
  unauthorized:
    "Prüfe, ob der Zugang noch gültig ist. Lege bei Bedarf in der App einen neuen Zugang an.",
  duplicate:
    "Der Eintrag ist möglicherweise schon vorhanden. Lass eine Person die Dublette in der App prüfen.",
  stale_version:
    "Lies die Akte, den Antrag oder den Bericht erneut und verwende die aktuelle Version.",
  not_found: "Prüfe die Kennung anhand der Liste, aus der sie stammt.",
  invalid_input:
    "Prüfe die zusammengehörenden Angaben zu Frist, Höhe und Quelle. Lass fehlende Angaben unklar.",
  evidence_required:
    "Gib bei einer Änderung der Frist oder Höhe die Quelle und das Prüfdatum im selben Aufruf an.",
  locked:
    "Anträge sind nur im Entwurf änderbar, Pflichten und Berichte nur nach der Bewilligung und solange die Pflicht offen ist. Während ein Versand läuft oder ungeklärt ist, geht beides nicht.",
  confirmed: "Bestätigte Einträge ändert nur eine Person in der App.",
  attachments_too_large: "Die Anlagen überschreiten die erlaubte Gesamtgröße.",
  note_too_long: "Kürze den neuen Absatz. Die vorhandenen Notizen bleiben erhalten.",
  expense_required: "Zuordnen lassen sich nur Ausgaben. Nimm eine Kennung aus ausgaben_lesen.",
  payment_missing:
    "Die Buchung fehlt im letzten Import. Lass eine Person die Buchhaltung in der App prüfen.",
  exceeds_payment:
    "Die Zuordnungen sind höher als der bezahlte Betrag. Prüfe den verfügbaren Rest.",
  aggregator_source:
    "Diese Adresse ist eine Sammlung von Programmen. Nenne die Seite des Förderers, auf der die Angaben stehen.",
  future_check:
    "Das Prüfdatum liegt in der Zukunft. Nenne den Tag, an dem du die Seite gelesen hast.",
  not_due:
    "Mindestens ein Eintrag ist unbekannt oder nicht mehr fällig. Lies den Suchauftrag erneut. Gespeichert wurde nichts.",
  search_paused: "Die Suche ist in der App pausiert. Beende den Lauf.",
  older_check:
    "Zu dieser Angabe liegt schon ein Vorschlag mit neuerem Prüfdatum vor. Prüfe die Seite erneut.",
  too_many_changes:
    "Zu diesem Treffer liegen schon 50 offene Vorschläge vor. Schlage keine weiteren vor, bis eine Person darüber entschieden hat.",
  unchanged: "Der Wert steht schon so im Treffer. Schlage nur Unterschiede vor.",
  already_rejected:
    "Eine Person hat genau diesen Wert schon verworfen. Schlage ihn nicht noch einmal vor.",
  program_rejected: "Zu abgelehnten Treffern gibt es keine Änderungsvorschläge.",
} as const;

export type Result = Record<string, unknown> & { error?: keyof typeof guidance };

export type Register = <Args>(
  name: string,
  description: string,
  inputSchema: StandardSchemaWithJSON<unknown, Args>,
  readOnlyHint: boolean,
  action: (args: Args) => Result | Promise<Result>,
) => void;
