import { readEnv } from "./env.ts";
import { serve } from "./serve.ts";

if (process.argv[2] === "health") {
  const port = process.env.ZUWENDUNG_PORT ?? "8210";
  const response = await fetch(`http://127.0.0.1:${port}/health`, {
    signal: AbortSignal.timeout(3000),
  }).catch(() => null);
  process.exit(response?.ok ? 0 : 1);
}

const { server, close } = serve(readEnv(process.env));
console.log(`Zuwendung listens on ${server.hostname}:${server.port}`);
const stop = () => {
  void close().then(() => process.exit(0));
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
