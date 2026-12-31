# Entwicklung

| Pfad | Inhalt |
| --- | --- |
| `apps/server` | Hono, Better Auth mit Passkeys, SQLite und Drizzle |
| `apps/web` | Solid 2, TanStack Router und Paraglide |
| `packages/foerderung` | Reine Funktionen für Statusübergänge |
| `e2e` | Playwright und axe |

```sh
bun install --frozen-lockfile
bun run dev:server   # API auf 18210
bun run dev:web      # Web auf 5187
bun run check        # Generierung, Typen, Lint, Solid-2-Regeln, Tests und Build
bunx playwright install chromium
bun run e2e          # Eigene API auf 28210 und Web auf 5188
bun audit
```

Der Server verlangt `ZUWENDUNG_SECRET_KEY` als 32 zufällige Bytes in Base64. Erzeuge sie beispielsweise mit
`openssl rand -base64 32`. Der Schlüssel bleibt für die Instanz stabil und gehört in die Laufzeitumgebung.
Die Ersteinrichtung braucht außerdem `ZUWENDUNG_SETUP_CODE`. Erzeuge ihn mit
`bun -e 'console.log(Array.from({length:3}, () => Array.from(crypto.getRandomValues(new Uint8Array(4)), b => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b & 31]).join("")).join("-"))'`
und gib ihn im Formular ein. Sobald der erste Vorstand den Verein eingerichtet hat, kannst du den Code aus
der Laufzeitumgebung entfernen. Einladungslinks laufen nach 48 Stunden ab.

Die Entwicklungsoberfläche leitet `/api` an Port 18210 weiter. Auf Port 8210 liefert der gebaute Server die
Web-App selbst aus. Setze dafür `ZUWENDUNG_URL` auf die öffentliche HTTPS-Origin oder im lokalen Test auf
`http://localhost:8210`. `ZUWENDUNG_DATA_DIR` und `ZUWENDUNG_WEB_DIR` geben die Verzeichnisse an.
Der Server bindet standardmäßig an Loopback. `ZUWENDUNG_TRUSTED_PROXIES` akzeptiert IP-Adressen und CIDR-Netze,
denen der Server beim Auswerten von Weiterleitungsheadern vertraut.

`bun run generate` erzeugt Übersetzungen und den Routenbaum. Nach einer Schemaänderung führt `bun run db:generate`
Drizzle Kit aus und bettet die Migrationen für den kompilierten Server ein. Ergänze Trigger in einer neuen
benutzerdefinierten Migration und aktualisiere danach die eingebettete Datei mit `bun scripts/migrations.ts`.

Die E2E-Prüfung startet eine SQLite-Datenbank im Arbeitsspeicher und erzeugt ihre Schlüssel zur Laufzeit.
Die gemeinsamen Prüfungen führst du nach der Generierung mit diesen Befehlen aus.

```sh
bun add --dev --no-save "github:firsttris/workflows#v1"
bunx checks
docker build -f Containerfile -t zuwendung:ci .
bash scripts/image-test.sh zuwendung:ci
```
