# Betrieb

Betreibe Zuwendung im privaten Netz. Lass einen Reverse Proxy HTTPS bereitstellen und leite Anfragen an den lokal
gebundenen App-Port weiter. Verwende für die App einen eigenen Hostnamen. Andere Dienste auf demselben Hostnamen
können vom Browser dieselben Cookies erhalten. Ein eigener Port trennt diese Cookies nicht.

## Compose und Einstellungen

Setze `ZUWENDUNG_IMAGE` auf die freigegebene Image-Version **mit Digest**. Die Adresse hat die Form
`REGISTRY/REPOSITORY:VERSION@sha256:DIGEST`. Den Digest findest du in der Zusammenfassung des Release-Workflows.
Erstelle vor dem ersten Start das benannte Volume mit `docker volume create "${ZUWENDUNG_DATA_VOLUME:?}"`.

```yaml
services:
  app:
    image: ${ZUWENDUNG_IMAGE:?}
    user: "65532:65532"
    read_only: true
    tmpfs:
      - /tmp:rw,noexec,nosuid,nodev,size=64m
    cap_drop: [ALL]
    security_opt: [no-new-privileges:true]
    mem_limit: 512m
    restart: unless-stopped
    ports:
      - "127.0.0.1:8210:8210"
    environment:
      ZUWENDUNG_URL: ${ZUWENDUNG_URL:?}
      ZUWENDUNG_SECRET_KEY: ${ZUWENDUNG_SECRET_KEY:?}
      ZUWENDUNG_SETUP_CODE: ${ZUWENDUNG_SETUP_CODE:-}
      ZUWENDUNG_TRUSTED_PROXIES: "172.30.82.1"
    volumes:
      - data:/data
    networks:
      - app

networks:
  app:
    driver: bridge
    ipam:
      config:
        - subnet: 172.30.82.0/24
          gateway: 172.30.82.1

volumes:
  data:
    external: true
    name: ${ZUWENDUNG_DATA_VOLUME:?}
```

| Variable | Wert |
| --- | --- |
| `ZUWENDUNG_IMAGE` | Freigegebene Version mit Digest für Compose |
| `ZUWENDUNG_DATA_VOLUME` | Name des Docker-Volumes für Datenbank und Dateien |
| `ZUWENDUNG_URL` | HTTPS-Origin der App ohne Pfad |
| `ZUWENDUNG_SECRET_KEY` | 32 zufällige Bytes in Base64, dauerhaft pro Instanz |
| `ZUWENDUNG_SETUP_CODE` | Einmalig für die Einrichtung, aus drei Blöcken zu je vier Zeichen |
| `ZUWENDUNG_TRUSTED_PROXIES` | Nur die Gateway-Adresse des App-Netzes für den Proxy auf dem Host |
| `ZUWENDUNG_SMTP_URL`, `ZUWENDUNG_MAIL_FROM` | Optional für Mail und Erinnerungen, immer zusammen setzen |
| `ZUWENDUNG_CALDAV_URL` | Optional für den Kalender |
| `ZUWENDUNG_SKIN_DIR` | Optional, Ordner mit eigenen Farben und Schriften |

Im Image sind Host, Port, Datenordner und Webverzeichnis bereits gesetzt. Lass Mail und Kalender beim ersten Start
ausgeschaltet. Solange Mail aus ist, gibt es keine Erinnerungen an Fristen. Setze bei der späteren Einrichtung
zusätzlich die entsprechenden Variablen unter `environment`. Das Format steht in [Entwicklung](entwicklung.md).

Das Image auf `ghcr.io` ist öffentlich und lässt sich ohne Anmeldung abrufen.

Den Zustand prüfst du ohne Anmeldung: `/livez` antwortet mit 200, solange der Prozess läuft. `/readyz` antwortet mit
503, wenn die App die Datenbank nicht lesen kann. `/health` antwortet wie `/readyz`, auch der Healthcheck im Image fragt
die Bereitschaft ab. Mail und Kalender gehören nicht dazu.

Die Lizenztexte der App und der eingebauten Pakete liegen im Image unter `/usr/share/licenses/zuwendung`.

Ein Reverse Proxy auf dem Docker-Host verbindet sich mit `127.0.0.1:8210`. Im App-Container kommt die
Verbindung in der Regel von der Gateway-Adresse des Docker-Netzes an. Wähle bei Konflikten ein freies Subnetz
und passe Gateway und `ZUWENDUNG_TRUSTED_PROXIES` gemeinsam an. Trage nur diese eine Adresse ein.
Wenn du das ganze Netz freigibst, können andere Container `X-Forwarded-For` fälschen. Bei einem leeren Wert
ignoriert die App den Header und alle Anfragen über den Proxy teilen sich die Begrenzung der Anmeldeversuche.

Lass den Proxy `X-Forwarded-For` mit der tatsächlichen Client-IP setzen oder sie rechts anhängen. Die App wertet
den Header nur bei einer Verbindung von der vertrauten Adresse aus und nimmt von rechts die erste unvertraute
IP. Prüfe mit einem Testkonto von zwei verschiedenen Client-IPs über den Proxy, ob die Begrenzung greift.
Wiederhole fehlerhafte Anmeldungen von der ersten IP bis HTTP 429 erscheint. Von der zweiten IP muss danach
eine Anmeldung möglich sein. Ein mitgeschickter `X-Forwarded-For` mit wechselnden fremden Adressen darf die
Begrenzung für die erste IP nicht zurücksetzen.

## Eigenes Aussehen

Ohne weitere Einstellung sieht die App neutral aus. Mit einem eigenen Ordner änderst du Farben und Schriften, ohne
das Image neu zu bauen. Lege dort `skin.css` ab, dazu bei Bedarf Schriften als `.woff2`. Binde den Ordner **nur lesbar**
ein und nenne ihn in der Variable:

```yaml
services:
  app:
    environment:
      ZUWENDUNG_SKIN_DIR: /skin
    volumes:
      - ./skin:/skin:ro
```

Die App liest den Ordner einmal beim Start. Starte sie nach einer Änderung neu. Erlaubt sind `skin.css` bis 256 KB und
bis zu 12 Schriften mit je höchstens 1 MB. Alle anderen Dateien ignoriert sie, symbolische Verweise lehnt sie
ab. Fehlt der Ordner oder `skin.css`, startet sie nicht und nennt den Grund. `skin.css` und die Schriften sind unter
`/skin/` ohne Anmeldung abrufbar. Lege dort nichts Vertrauliches ab.

Das Beispiel verwendet erfundene Farben und eine erfundene Schrift:

```css
@font-face {
  font-family: "Beispielschrift";
  src: url("/skin/beispielschrift.woff2") format("woff2");
  font-display: swap;
}

:root {
  --primary: #0f766e;
  --primary-foreground: #ffffff;
  --link: #0f766e;
  --tint: #f0fdfa;
  --font-heading: "Beispielschrift", var(--font-body);
}

@media (prefers-color-scheme: dark) {
  :root {
    --primary: #5eead4;
    --primary-foreground: #042f2e;
    --link: #5eead4;
    --tint: #0b2625;
  }
}
```

Diese Tokens kannst du setzen:

| Token | Wofür |
| --- | --- |
| `--background`, `--sidebar`, `--muted` | Seite, Seitenleiste, ruhige Flächen |
| `--foreground`, `--muted-foreground` | Text und Nebentext |
| `--border`, `--control-border` | Trennlinien, Rahmen von Bedienelementen |
| `--primary`, `--primary-foreground` | Hauptaktion und Text darauf |
| `--link` | Links und Fokusrahmen |
| `--tint`, `--accent-surface` | Nächster Schritt, aktive Navigation, Hover und neutrale Statuszeichen |
| `--success`, `--success-surface` | Erfüllt, bewilligt |
| `--warning`, `--warning-surface` | Unklar oder offen |
| `--danger`, `--danger-surface` | Fehler und überfällig |
| `--info`, `--info-surface` | Eingereicht, Vorschläge |
| `--logo-surface` | Fläche hinter dem Logo des Vereins |
| `--logo-filter` | CSS-Filter für das Logo, zum Beispiel um ein einfarbiges Logo im dunklen Modus aufzuhellen. Er wirkt auch auf die Fläche dahinter |
| `--overlay` | Abdunklung hinter Dialogen |
| `--font-body`, `--font-heading`, `--font-code` | Text, Seitentitel und App-Name, Kennungen |

Setze jede Farbe für hell **und** dunkel. Ein Wert, der nur unter `:root` steht, gilt auch im dunklen Modus.
Andere Regeln als Tokens und `@font-face` können mit jeder neuen Version brechen.

Du bist für die Kontraste deiner Farben verantwortlich. Text braucht mindestens 4,5:1 zu seiner Fläche, Bedienelemente
und der Fokusrahmen 3:1, hell und dunkel. Prüfe besonders `--primary-foreground` auf `--primary`, `--muted-foreground`
auf `--muted` und `--accent-surface` sowie jede Statusfarbe auf ihrer `-surface`. Verwende nur Schriften, deren Lizenz
das Ausliefern im Web erlaubt. Die App lädt nichts von fremden Servern, Adressen außerhalb blockiert der Browser.

Das Logo gehört nicht in diesen Ordner. Du lädst es in der App unter **Vereinsdaten** als SVG bis 200 KB hoch. Es liegt
in der Datenbank und damit in jeder Sicherung. Die App prüft es gegen eine feste Liste erlaubter Elemente und
Attribute. Skripte, fremde Verweise und eingebettete Bilder lehnt sie mit Grund ab, statt die Datei zu ändern.

## Einrichtung und Schlüssel

Erzeuge den Schlüssel in einer privaten Shell mit `openssl rand -base64 32`. Speichere ihn im Passwortspeicher
und übergib ihn geschützt an die Laufzeitumgebung. Better Auth verwendet ihn für signierte Sitzungscookies.
Für CalDAV leitet die App daraus HMAC-Kennungen für das Kalenderziel, die Termin-IDs und die Fingerabdrücke
der Termine ab. Die App speichert keine mit diesem Schlüssel verschlüsselten Zugangsdaten.

Mit einem neuen Schlüssel werden vorhandene Sitzungscookies ungültig und alle müssen sich erneut anmelden.
Beim nächsten Kalenderabgleich erkennt die App ein neues Ziel und legt offene Termine mit neuen IDs an.
Die alten Termine bleiben im Kalender und können doppelt erscheinen. Verwende bei einer Rücksicherung
weiter den Originalschlüssel. Bewahre ihn getrennt von den Archiven auf.

Erzeuge den Einrichtungscode mit dem Befehl aus [Entwicklung](entwicklung.md). Starte mit
`docker compose up -d`, öffne `/einrichtung` und lege das erste Vorstandsmitglied an. Melde dich an und richte
einen Passkey ein. Entferne den Einrichtungscode aus der Laufzeitumgebung und lass Compose den Container mit
`docker compose up -d` neu erstellen. Verwende bis zur geprüften Rücksicherung und dritten Kopie nur Beispieldaten.

## Backup

Stoppe die App für das Backup und archiviere den gesamten Datenordner. Halte mehrere Stände lokal und an einem
zweiten Ort. Schütze die Archive beim Speichern und Übertragen. Sie enthalten die Vereinsdaten im Klartext.
Prüfe für den Zeitplan, dass Fehler gemeldet werden und die App danach wieder startet.

Die Beispiele verwenden `BACKUP_IMAGE` für ein geprüftes Hilfsimage mit Digest, Shell, GNU tar und gzip. Es braucht
kein Netzwerk. Setze `ARCHIVE` auf einen neuen Dateinamen in einem geschützten Verzeichnis. Die Shell legt die Datei
mit den Rechten des ausführenden Kontos an.

```sh
(
  set -eu
  umask 077
  : "${ZUWENDUNG_DATA_VOLUME:?}" "${BACKUP_IMAGE:?}" "${ARCHIVE:?}"
  docker volume inspect "$ZUWENDUNG_DATA_VOLUME" >/dev/null || exit 1
  part="$ARCHIVE.part"
  if [ -e "$ARCHIVE" ] || [ -L "$ARCHIVE" ] || [ -L "$part" ]; then
    echo "Das Archiv oder ein symbolischer Link existiert bereits." >&2
    exit 1
  fi
  (set -C; : > "$part") || exit 1

  finish_backup() {
    status=$?
    trap - EXIT
    trap 'status=130' INT
    trap 'status=143' TERM
    if [ "$status" -eq 0 ]; then
      mv -T -- "$part" "$ARCHIVE" || status=1
    else
      rm -f -- "$part" || :
    fi
    if ! docker compose start app; then
      echo "Die App ist nach dem Backup nicht gestartet." >&2
      [ "$status" -ne 0 ] || status=1
    fi
    exit "$status"
  }
  trap finish_backup EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM

  docker compose stop app || exit 1
  docker run --rm --network none --user 0:0 \
    --mount "type=volume,src=$ZUWENDUNG_DATA_VOLUME,dst=/data,readonly" \
    --entrypoint tar "$BACKUP_IMAGE" --numeric-owner -czf - -C /data . > "$part" || exit 1
  gzip -t "$part" || exit 1
  entries=$(tar -tzf "$part") || exit 1
  if ! printf '%s\n' "$entries" | grep -Fxq './zuwendung.sqlite'; then
    echo "Im Backup fehlt ./zuwendung.sqlite." >&2
    exit 1
  fi
)
```

Das Archiv bekommt seinen endgültigen Namen erst nach bestandener Prüfung. Startet die App danach nicht, bleibt das
Archiv erhalten und der Befehl endet mit einem Fehler. Brich ein laufendes Backup über die ganze Prozessgruppe ab.
Ein Signal nur an die äußere Shell beendet das Archivieren nicht.

Vergleiche bei der Übertragung die Prüfsumme der Kopie mit der lokalen Datei. Dieser Schritt ist Pflicht, denn
einzelne veränderte Zeichen in Texten erkennt die Datenbankprüfung nicht. Die Arbeit am laufenden Dienst,
Speicherorte und der Zeitplan gehören in den privaten Serverplan.

## Rücksicherung

1. Stoppe die App. Prüfe Archiv und Prüfsumme. Mit `gzip -t "$ARCHIVE"` und `tar -tzf "$ARCHIVE"` prüfst du,
   ob das Archiv lesbar ist und `./zuwendung.sqlite` enthält.
2. Erstelle ein **neues, leeres Volume** und setze `ZUWENDUNG_DATA_VOLUME` auf dessen Namen. Lass das bisherige
   Volume für den Rückweg stehen. Wenn du ein altes Zielvolume wiederverwendest, müssen vor dem Entpacken alle
   alten Daten weg, insbesondere `zuwendung.sqlite-wal` und `zuwendung.sqlite-shm`. Alte SQLite-Nebendateien können
   eine wiederhergestellte Datenbank beschädigen. Der Befehl in Schritt 3 bricht bei einem nicht leeren Volume ab.
3. Spiele das Archiv mit Besitzern und Rechten ein. Das Datenverzeichnis muss für UID 65532 beschreibbar sein.

   ```sh
   (
     set -eu
     : "${ZUWENDUNG_DATA_VOLUME:?}" "${BACKUP_IMAGE:?}" "${ARCHIVE:?}"
     docker volume inspect "$ZUWENDUNG_DATA_VOLUME" >/dev/null || exit 1
     docker run --rm -i --network none --user 0:0 \
       --mount "type=volume,src=$ZUWENDUNG_DATA_VOLUME,dst=/data" \
       --entrypoint sh "$BACKUP_IMAGE" -c '
         if ! entries=$(ls -A /data) || [ -n "$entries" ]; then
           echo "Das Zielvolume ist nicht leer." >&2
           exit 1
         fi
         exec tar --extract --gzip --file - --directory /data \
           --numeric-owner --same-owner --same-permissions
       ' < "$ARCHIVE"
   )
   ```

4. Setze `BUN_IMAGE` auf das Bun-Basis-Image mit Digest aus der ersten Zeile des [Containerfiles](../Containerfile).
   Prüfe die eingespielte Datenbank vor dem App-Start. Die Prüfung läuft als App-Benutzer, damit SQLite
   Nebendateien mit dem richtigen Besitzer öffnet oder anlegt. Starte die App erst bei erfolgreicher Prüfung.

   ```sh
   (
     set -eu
     : "${ZUWENDUNG_DATA_VOLUME:?}" "${BUN_IMAGE:?}"
     docker volume inspect "$ZUWENDUNG_DATA_VOLUME" >/dev/null || exit 1
     docker run --rm --network none --user 65532:65532 \
       --mount "type=volume,src=$ZUWENDUNG_DATA_VOLUME,dst=/data" \
       --entrypoint bun "$BUN_IMAGE" --no-env-file -e '
         import { Database } from "bun:sqlite";
         const db = new Database("/data/zuwendung.sqlite", { readwrite: true });
         try {
           const rows = db.query("PRAGMA integrity_check").values();
           if (rows.length !== 1 || rows[0][0] !== "ok") {
             throw new Error(JSON.stringify(rows));
           }
           console.log("SQLite integrity check: ok");
         } finally {
           db.close();
         }
       '
   )
   ```

5. Beschränke den Zugriff auf die für die Rücksicherung zuständigen Personen. Starte dann die passende
   Image-Version mit dem ursprünglichen Schlüssel ohne Einrichtungscode. Seit dem Backup entzogene Zugänge
   können wieder gültig sein. Gleiche die Mitglieder unter **Personen** ab und entferne ausgeschiedene
   Mitglieder erneut. Lass jedes verbleibende Mitglied unter **Personen** bei **Passkeys** seine eigenen
   Passkeys prüfen und seitdem entfernte Schlüssel erneut löschen. Gleiche unter **Zugänge** die MCP-Zugänge
   ab und sperre seit dem Backup entzogene Zugänge erneut.

   Einladungslinks, die beim Backup noch offen waren, können wieder gelten. Ist das nicht auszuschließen, lass
   bis 48 Stunden nach dem Backup nur einzelne bekannte Mitglieder zu, auch für die Prüfung ihrer Passkeys.
   Gib die App erst danach für alle frei.

6. Prüfe den Zustand mit `docker compose ps`, melde dich an und öffne Treffer, Akten und Dateien. Bei einer
   Rücksicherungsprobe mit Beispieldaten vergleichst du die heruntergeladene Datei Byte für Byte und prüfst,
   dass der Eintrag nach dem Backup fehlt. Halte Datum, Dauer und Ergebnis fest.

## Update und Rückweg

Mach vor dem Update ein geprüftes Backup und notiere den bisherigen Digest. Zieh das neue Image anhand seines
Digests und starte die App damit neu. Prüfe die Anmeldung und öffne eine Akte mit Datei.

Migrationen laufen beim Start und gehen nur vorwärts. Für den Rückweg stoppst du die App und stellst das Backup
von **vor** dem Update in einem neuen Volume wieder her. Starte den alten Digest mit diesem Volume und demselben
Schlüssel. Änderungen seit diesem Backup fehlen danach.
