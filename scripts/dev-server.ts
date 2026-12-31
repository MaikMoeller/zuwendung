import { readEnv } from "../apps/server/src/env.ts";
import { serve } from "../apps/server/src/serve.ts";

const env = readEnv({
  ...process.env,
  ZUWENDUNG_URL: process.env.ZUWENDUNG_URL ?? "http://localhost:5187",
  ZUWENDUNG_PORT: process.env.ZUWENDUNG_PORT ?? "18210",
});
const { server, close } = serve(env);
console.log(`Zuwendung API listens on ${server.hostname}:${server.port}`);
const stop = () => {
  void close().then(() => process.exit(0));
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
