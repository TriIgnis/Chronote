import { createServer, request as sendRequest } from "node:http";
import { describe, expect, it, vi } from "vitest";
import { CaptureStateStream, createToggleHandler } from "../src/ipc/LocalServer";

const anchor = { version: 1, source: "ball", anchor: { x: 800, y: 120, width: 76, height: 76 } };
const closed = { phase: "closed" as const, duration: 300, breathing: true, snapToEdge: false };

describe("local trigger server", () => {
 it("updates the anchor without calling toggle and streams authoritative window phases", async () => {
  const toggle = (trigger?: unknown) => toggles.push(trigger);
  const toggles: unknown[] = [];
  const anchors: unknown[] = [];
  const states = new CaptureStateStream(() => closed);
  let port = 0;
  let stream: ReturnType<typeof sendRequest> | undefined;
  const server = createServer(createToggleHandler(() => port, () => "vault-a", toggle, trigger => anchors.push(trigger), states));
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as { port: number }).port;
  const base = `http://127.0.0.1:${port}`;
  const post = (path: string, data: unknown, vault = "vault-a") => new Promise<number>((resolve, reject) => {
   const body = JSON.stringify(data);
   const request = sendRequest(base + path, { method: "POST", headers: {
    "content-type": "application/json", "content-length": Buffer.byteLength(body), "x-chronote-vault": vault,
   } }, response => { response.resume(); response.on("end", () => resolve(response.statusCode!)); });
   request.on("error", reject);
   request.end(body);
  });
  const phases: string[] = [];
  try {
   expect(await post("/anchor-update", anchor, "vault-b")).toBe(409);
   expect(await post("/anchor-update", anchor)).toBe(200);
   expect(await post("/toggle", { ...anchor, action: "anchor" })).toBe(200);
   expect(toggles).toEqual([]);
   expect(anchors).toEqual([anchor, { ...anchor, action: "anchor" }]);
   await new Promise<void>((resolve, reject) => {
    stream = sendRequest(base + "/capture-state", { headers: { "x-chronote-vault": "vault-a" } }, response => {
     if (response.statusCode !== 200) { reject(new Error(`HTTP ${response.statusCode}`)); return; }
     let buffer = "";
     response.setEncoding("utf8");
     response.on("data", chunk => {
      buffer += chunk;
      for (let index = buffer.indexOf("\n\n"); index >= 0; index = buffer.indexOf("\n\n")) {
       phases.push(JSON.parse(buffer.slice(6, index)).phase);
       buffer = buffer.slice(index + 2);
      }
      if (phases.length === 1) resolve();
     });
    });
    stream.on("error", reject);
    stream.end();
   });
   const newAnchor = { ...anchor, anchor: { ...anchor.anchor, x: 920 } };
   expect(await post("/toggle", newAnchor)).toBe(200);
   expect(toggles).toEqual([newAnchor]);
   for (const phase of ["opening", "open", "closing", "closed"] as const) states.publish({ ...closed, phase });
   await vi.waitFor(() => expect(phases).toEqual(["closed", "opening", "open", "closing", "closed"]));
  } finally {
   stream?.destroy();
   states.close();
   server.closeAllConnections();
   await new Promise<void>(resolve => server.close(() => resolve()));
  }
 });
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
