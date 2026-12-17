import test from "node:test";
import assert from "node:assert/strict";
import { T3Client } from "./t3Client.js";
import type { DiscoveredServer } from "./serverDiscovery.js";

for (const origin of ["https://paired.example:8443/", "http://127.0.0.1:3773/"]) {
  test(`DPoP signs the WebSocket upgrade against ${origin}`, async (t) => {
    t.mock.method(globalThis, "fetch", async () => Response.json({
      ticket: "test-ticket", expiresAt: "2099-01-01T00:00:00.000Z",
    }));
    const proofs: string[] = [];
    const client = new T3Client();
    await assert.rejects(client.connect({ origin } as DiscoveredServer, {
      scheme: "DPoP",
      current: async () => ({ token: "test-token", expiresAt: null }),
      proof: async (method, url) => {
        proofs.push(`${method} ${url}`);
        if (method === "GET") throw new Error("Stop before opening a socket");
        return "test-proof";
      },
    }));
    assert.deepEqual(proofs, [`POST ${origin}api/auth/websocket-ticket/rpc`, `GET ${origin}ws`]);
  });
}
