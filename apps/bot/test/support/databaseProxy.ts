import { once } from "node:events";
import { connect, createServer, type AddressInfo, type Socket } from "node:net";
import { testDatabaseUrl } from "./testDatabaseUrl.ts";

export interface DatabaseProxy {
  readonly url: string;
  /** Drops every connection and refuses new ones, like a database that was stopped. */
  cut(): void;
  restore(): void;
  close(): Promise<void>;
}

/** Sits between the bot and PostgreSQL, so that a test can take the database away. */
export async function startDatabaseProxy(): Promise<DatabaseProxy> {
  const target = testDatabaseUrl();
  const sockets = new Set<Socket>();
  let open = true;

  const server = createServer((incoming) => {
    if (!open) {
      incoming.destroy();
      return;
    }
    const outgoing = connect(Number(target.port || 5432), target.hostname);
    for (const socket of [incoming, outgoing]) {
      sockets.add(socket);
      socket.on("error", () => undefined);
      socket.on("close", () => {
        sockets.delete(socket);
        incoming.destroy();
        outgoing.destroy();
      });
    }
    incoming.pipe(outgoing).pipe(incoming);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  const url = new URL(target);
  url.hostname = "127.0.0.1";
  url.port = String((server.address() as AddressInfo).port);

  const drop = () => {
    for (const socket of sockets) socket.destroy();
  };
  return {
    url: url.href,
    cut() {
      open = false;
      drop();
    },
    restore() {
      open = true;
    },
    async close() {
      server.close();
      drop();
      await once(server, "close");
    },
  };
}
