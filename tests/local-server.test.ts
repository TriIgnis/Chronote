import { createServer, request as sendRequest } from "node:http";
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
   const request = (method = "GET", headers: Record<string, string> = {}, body = "") => new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = sendRequest({ hostname: "127.0.0.1", port, path: "/toggle", method, headers }, res => {
     let responseBody = "";
     res.setEncoding("utf8");
     res.on("data", chunk => { responseBody += chunk; });
     res.on("end", () => resolve({ status: res.statusCode!, body: responseBody }));
    });
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
   });
   expect((await request()).status).toBe(200);
   expect((await request("GET", { origin: "https://example.com" })).status).toBe(403);
   expect((await request("GET", { "x-chronote-vault": "vault-b" })).status).toBe(409);
   expect((await request("GET", { "x-chronote-vault": "vault-a" })).status).toBe(200);
   expect(calls).toBe(2);
  } finally {
   await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
 });

 it("passes validated floating-ball bounds to the toggle callback", async () => {
  let port = 0;
  let received: unknown;
  const server = createServer(createToggleHandler(() => port, () => "vault-a", trigger => { received = trigger; }));
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as { port: number }).port;
  try {
   const body = JSON.stringify({ version: 1, source: "ball", anchor: { x: 800, y: 120, width: 76, height: 76 } });
   const response = await new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = sendRequest({ hostname: "127.0.0.1", port, path: "/toggle", method: "POST", headers: {
     "content-type": "application/json", "content-length": String(Buffer.byteLength(body)), "x-chronote-vault": "vault-a",
    } }, res => {
     let responseBody = "";
     res.setEncoding("utf8");
     res.on("data", chunk => { responseBody += chunk; });
     res.on("end", () => resolve({ status: res.statusCode!, body: responseBody }));
    });
    req.on("error", reject);
    req.end(body);
   });
   expect(response.status).toBe(200);
   expect(received).toEqual({ version: 1, source: "ball", anchor: { x: 800, y: 120, width: 76, height: 76 } });
  } finally {
   await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
 });

 it("accepts an unanchored tray request", async () => {
  let port = 0;
  let received: unknown;
  const server = createServer(createToggleHandler(() => port, () => "vault-a", trigger => { received = trigger; }));
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as { port: number }).port;
  try {
   const body = JSON.stringify({ version: 1, source: "tray", anchor: null });
   const response = await new Promise<number>((resolve, reject) => {
    const req = sendRequest({ hostname: "127.0.0.1", port, path: "/toggle", method: "POST", headers: {
     "content-type": "application/json", "content-length": String(Buffer.byteLength(body)),
    } }, res => { res.resume(); res.on("end", () => resolve(res.statusCode!)); });
    req.on("error", reject);
    req.end(body);
   });
   expect(response).toBe(200);
   expect(received).toEqual({ version: 1, source: "tray", anchor: null });
  } finally {
   await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
 });
});
