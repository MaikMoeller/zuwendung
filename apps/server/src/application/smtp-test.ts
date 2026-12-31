import { once } from "node:events";
import { createServer, type Socket } from "node:net";

export type Scenario =
  | "accept"
  | "reject_recipient"
  | "reject_data"
  | "timeout"
  | "timeout_before_data"
  | "close_after_data";

export const smtpTestServer = async (choose: (recipient: string) => Scenario = () => "accept") => {
  const received: { recipient: string; raw: Buffer }[] = [];
  const recipients: string[] = [];
  const sockets = new Set<Socket>();
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => undefined);
    socket.setEncoding("latin1");
    socket.write("220 test.example.invalid test SMTP\r\n");
    // let: buffer fragmented commands and DATA across TCP packets.
    let pending = "";
    // let: keep the envelope recipient for the next DATA command.
    let recipient = "";
    // let: choose the response once the recipient is known.
    let scenario: Scenario = "accept";
    // let: switch between line-based commands and the dot-terminated message.
    let transfer = false;

    const command = (line: string) => {
      if (/^(?:EHLO|HELO) /i.test(line))
        socket.write("250-test.example.invalid\r\n250 PIPELINING\r\n");
      else if (/^MAIL FROM:/i.test(line)) socket.write("250 ok\r\n");
      else if (/^RCPT TO:/i.test(line)) {
        recipient = line.slice(line.indexOf("<") + 1, line.indexOf(">"));
        recipients.push(recipient);
        scenario = choose(recipient);
        if (scenario !== "timeout_before_data")
          socket.write(
            scenario === "reject_recipient" ? "550 recipient rejected\r\n" : "250 ok\r\n",
          );
      } else if (line === "DATA") {
        if (scenario === "timeout_before_data") return;
        if (scenario === "reject_recipient") {
          socket.write("554 no recipients\r\n");
          return;
        }
        transfer = true;
        socket.write("354 continue\r\n");
      } else if (line === "QUIT") socket.end("221 bye\r\n");
    };

    socket.on("data", (chunk: string) => {
      pending += chunk;
      while (pending) {
        if (transfer) {
          const end = pending.indexOf("\r\n.\r\n");
          if (end < 0) return;
          const raw = Buffer.from(pending.slice(0, end + 2).replace(/^\.\./gm, "."), "latin1");
          pending = pending.slice(end + 5);
          transfer = false;
          received.push({ recipient, raw });
          if (scenario === "close_after_data") return void socket.destroy();
          if (scenario !== "timeout")
            socket.write(
              scenario === "reject_data" ? "450 test rejection\r\n" : "250 accepted\r\n",
            );
        } else {
          const end = pending.indexOf("\r\n");
          if (end < 0) return;
          const line = pending.slice(0, end);
          pending = pending.slice(end + 2);
          command(line);
        }
      }
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing SMTP test port");
  return {
    url: `smtp://127.0.0.1:${address.port}?tls=no`,
    received,
    recipients,
    close: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    },
  };
};
