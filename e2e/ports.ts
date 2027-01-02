/** Free ports for a second run at the same time. Each run has its own server and database. */
export const apiPort = process.env.ZUWENDUNG_E2E_API_PORT ?? "28210";
export const webPort = process.env.ZUWENDUNG_E2E_WEB_PORT ?? "5188";
export const apiOrigin = `http://127.0.0.1:${apiPort}`;
export const webOrigin = `http://localhost:${webPort}`;
