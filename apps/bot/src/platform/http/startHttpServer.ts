import { once } from "node:events";
import { serve } from "@hono/node-server";
import type { Hono } from "hono";

export interface HttpServer {
  close(): Promise<void>;
}

/** Resolves once the server listens. Rejects when the port can't be used. */
export async function startHttpServer(app: Pick<Hono, "fetch">, port: number): Promise<HttpServer> {
  const server = serve({ fetch: app.fetch, port });
  await once(server, "listening");

  return {
    async close() {
      server.close();
      await once(server, "close");
    },
  };
}
