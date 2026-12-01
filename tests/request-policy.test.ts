import { describe, expect, it } from "vitest";
import { validateToggleRequest } from "../src/ipc/RequestPolicy";
const valid = { remoteAddress: "127.0.0.1", method: "GET", url: "/toggle", host: "127.0.0.1:51235", port: 51235, headers: {} };
describe("local toggle request policy", () => {
 it("allows the desktop companion request", () => expect(validateToggleRequest(valid)).toBe(200));
 it("rejects non-loopback peers", () => expect(validateToggleRequest({ ...valid, remoteAddress: "192.0.2.1" })).toBe(403));
 it("rejects a foreign Host header", () => expect(validateToggleRequest({ ...valid, host: "example.com" })).toBe(403));
 it("rejects browser-origin requests", () => expect(validateToggleRequest({ ...valid, headers: { origin: "https://example.com" } })).toBe(403));
 it("rejects browser fetch metadata", () => expect(validateToggleRequest({ ...valid, headers: { "sec-fetch-site": "cross-site" } })).toBe(403));
 it("rejects request bodies", () => expect(validateToggleRequest({ ...valid, headers: { "content-length": "2" } })).toBe(400));
 it("accepts versioned companion POST requests with JSON bodies", () => {
  expect(validateToggleRequest({ ...valid, method: "POST", headers: { "content-type": "application/json", "content-length": "83" } })).toBe(200);
 });
 it("rejects oversized companion JSON", () => {
  expect(validateToggleRequest({ ...valid, method: "POST", headers: { "content-type": "application/json", "content-length": "1025" } })).toBe(413);
 });
 it("rejects unsupported paths and methods", () => {
  expect(validateToggleRequest({ ...valid, url: "/other" })).toBe(404);
  expect(validateToggleRequest({ ...valid, method: "PUT" })).toBe(405);
 });
});
