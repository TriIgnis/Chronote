import { createServer, get } from "node:http";
import { describe, expect, it } from "vitest";
import { createToggleHandler } from "../src/ipc/LocalServer";

describe("local trigger server", () => {
 it("accepts a companion request and rejects a browser-origin request", async () => {
  let calls = 0;
  let port = 0;
  const server = createServer(createToggleHandler(() => port, () => "vault-a", () => { calls++; }));
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as { port: number }).port;
  try {
   const request = (headers: Record<string, string> = {}) => new Promise<number>((resolve, reject) => {
    const req = get({ hostname: "127.0.0.1", port, path: "/toggle", headers }, res => { res.resume(); resolve(res.statusCode!); });
    req.on("error", reject);
   });
   expect(await request()).toBe(200);
   expect(await request({ origin: "https://example.com" })).toBe(403);
   expect(await request({ "x-chronote-vault": "vault-b" })).toBe(409);
   expect(await request({ "x-chronote-vault": "vault-a" })).toBe(200);
   expect(calls).toBe(2);
  } finally {
   await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
 });
});
