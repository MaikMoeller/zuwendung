# Betrieb

Betreibe Zuwendung im privaten Netz. Lass einen Reverse Proxy HTTPS bereitstellen und leite Anfragen an den lokal
gebundenen App-Port weiter. Verwende für die App einen eigenen Hostnamen. Andere Dienste auf demselben Hostnamen
können vom Browser dieselben Cookies erhalten. Ein eigener Port trennt diese Cookies nicht.

## Compose und Einstellungen

Setze `ZUWENDUNG_IMAGE` auf die freigegebene Image-Version **mit Digest**. Die Adresse hat die Form
`REGISTRY/REPOSITORY:VERSION@sha256:DIGEST`. Den Digest findest du in der Zusammenfassung des Release-Workflows.
Erstelle vor dem ersten Start das benannte Volume mit `docker volume create "$ZUWENDUNG_DATA_VOLUME"`.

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
      ZUWENDUNG_TRUSTED_PROXIES: ${ZUWENDUNG_TRUSTED_PROXIES:-}
    volumes:
      - data:/data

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
| `ZUWENDUNG_TRUSTED_PROXIES` | IP-Adressen oder CIDR-Bereiche der unmittelbar vorgeschalteten Proxys, bei mehreren durch Kommas getrennt |
| `ZUWENDUNG_SMTP_URL`, `ZUWENDUNG_MAIL_FROM` | Optional für Mail und Erinnerungen, immer zusammen setzen |
| `ZUWENDUNG_CALDAV_URL` | Optional für den Kalender |

Im Image sind Host, Port, Datenordner und Webverzeichnis bereits gesetzt. Lass Mail und Kalender beim ersten Start
ausgeschaltet. Solange Mail aus ist, gibt es keine Erinnerungen an Fristen. Setze bei der späteren Einrichtung
zusätzlich die entsprechenden Variablen unter `environment`. Das Format steht in [Entwicklung](entwicklung.md).

## Einrichtung und Schlüssel

Erzeuge den Schlüssel in einer privaten Shell mit `openssl rand -base64 32`. Speichere ihn im Passwortspeicher
und übergib ihn geschützt an die Laufzeitumgebung. Die App verwendet ihn für Sitzungen und verschlüsselte
Zugangsdaten. Für eine Rücksicherung brauchst du denselben Schlüssel. Bewahre ihn getrennt von den Archiven auf.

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
  docker compose stop app
  trap 'docker compose start app' EXIT
  docker run --rm --network none \
    --mount "type=volume,src=$ZUWENDUNG_DATA_VOLUME,dst=/data,readonly" \
    --entrypoint tar "$BACKUP_IMAGE" --numeric-owner -czf - -C /data . > "$ARCHIVE"
  gzip -t "$ARCHIVE"
)
```

Vergleiche bei der Übertragung die Prüfsumme der Kopie mit der lokalen Datei. Die Arbeit am laufenden Dienst,
Speicherorte und der Zeitplan gehören in den privaten Serverplan.

## Rücksicherung

1. Stoppe die App. Prüfe Archiv und Prüfsumme. Mit `gzip -t "$ARCHIVE"` und `tar -tzf "$ARCHIVE"` prüfst du,
   ob das Archiv lesbar ist und `./zuwendung.sqlite` enthält.
2. Erstelle ein **neues, leeres Volume** und setze `ZUWENDUNG_DATA_VOLUME` auf dessen Namen. Lass das bisherige
   Volume für den Rückweg stehen. Wenn du ein altes Zielvolume wiederverwendest, müssen vor dem Entpacken alle
   alten Daten weg, insbesondere `zuwendung.sqlite-wal` und `zuwendung.sqlite-shm`. Alte SQLite-Nebendateien können
   eine wiederhergestellte Datenbank beschädigen.
3. Spiele das Archiv mit Besitzern und Rechten ein. Das Datenverzeichnis muss für UID 65532 beschreibbar sein.

   ```sh
   docker run --rm -i --network none \
     --mount "type=volume,src=$ZUWENDUNG_DATA_VOLUME,dst=/data" \
     --entrypoint tar "$BACKUP_IMAGE" --extract --gzip --file - --directory /data \
     --numeric-owner --same-owner --same-permissions < "$ARCHIVE"
   ```

4. Starte die passende Image-Version mit dem ursprünglichen Schlüssel ohne Einrichtungscode. Prüfe den Zustand
   mit `docker compose ps`, melde dich an und öffne Treffer, Akten und Dateien. Beim Ernstfall mit Beispieldaten
   vergleichst du die heruntergeladene Datei Byte für Byte und prüfst, dass der Eintrag nach dem Backup fehlt.
   Halte Datum, Dauer und Ergebnis fest.

## Update und Rückweg

Mach vor dem Update ein geprüftes Backup und notiere den bisherigen Digest. Zieh das neue Image anhand seines
Digests und starte die App damit neu. Prüfe die Anmeldung und öffne eine Akte mit Datei.

Migrationen laufen beim Start und gehen nur vorwärts. Für den Rückweg stoppst du die App und stellst das Backup
von **vor** dem Update in einem neuen Volume wieder her. Starte den alten Digest mit diesem Volume und demselben
Schlüssel. Änderungen seit diesem Backup fehlen danach.
