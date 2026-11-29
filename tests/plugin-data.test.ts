import { describe, expect, it } from "vitest";
import { PluginDataStore } from "../src/storage/PluginDataStore";

describe("plugin data persistence", () => {
 it("preserves both settings and draft when writes overlap", async () => {
  let disk: Record<string, unknown> = { captureMode: "daily" };
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  let calls = 0;
  const store = new PluginDataStore(disk, async data => {
   if (++calls === 1) await wait;
   disk = structuredClone(data);
  });
  const first = store.update({ draft: { content: "idea" } });
  const second = store.update({ captureMode: "note" });
  release();
  await Promise.all([first, second]);
  expect(disk).toEqual({ captureMode: "note", draft: { content: "idea" } });
 });
 it("keeps the queue usable after a failed write", async () => {
  let disk: Record<string, unknown> = { captureMode: "daily" };
  let fail = true;
  const store = new PluginDataStore(disk, async data => {
   if (fail) { fail = false; throw new Error("disk full"); }
   disk = structuredClone(data);
  });
  await expect(store.update({ draft: { content: "draft" } })).rejects.toThrow("disk full");
  await store.update({ captureMode: "note" });
  expect(disk).toEqual({ captureMode: "note" });
 });
});
