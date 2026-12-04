import { describe, expect, it, vi } from "vitest";
import { DraftStore } from "../src/storage/DraftStore";

describe("draft storage", () => {
 it("debounces changes and persists the latest content", async () => {
  vi.useFakeTimers();
  let disk: unknown = null;
  const store = new DraftStore(null, async draft => { disk = draft; });
  store.edit("one", "daily", "");
  store.edit("two", "daily", "");
  await vi.advanceTimersByTimeAsync(700);
  expect(disk).toMatchObject({ content: "two", targetMode: "daily", schemaVersion: 1 });
  vi.useRealTimers();
 });
 it("keeps an edited draft when an older archive finishes", async () => {
  let disk: any = null;
  const store = new DraftStore(null, async draft => { disk = draft; });
  store.edit("old", "daily", "");
  const old = store.current!;
  store.edit("new", "daily", "");
  await store.clearIfUnchanged(old);
  await store.flush();
  expect(disk.content).toBe("new");
 });
 it("assigns a new identity when editing while an archive is pending", async () => {
  const store = new DraftStore(null, async () => {});
  store.edit("old", "daily", "");
  const old = await store.prepareArchive("2026-11-29.md", "12:00:00", "daily");
  store.edit("new", "daily", "");
  expect(store.current?.draftId).not.toBe(old.draftId);
  expect(store.current?.archivePath).toBeUndefined();
  await store.flush();
 });
 it("does not archive a newer draft when it changes during preparation", async () => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const store = new DraftStore(null, async () => { await pending; });
  store.edit("old", "daily", "");
  const preparing = store.prepareArchive("2026-11-29.md", "12:00:00", "daily");
  store.edit("new", "daily", "");
  release();
  await expect(preparing).rejects.toThrow("草稿已更改");
  await store.flush();
  expect(store.current?.content).toBe("new");
 });
 it("restores a newer draft if archive cleanup races with editing", async () => {
  let disk: DraftRecord | null = null;
  let release!: () => void;
  const cleanup = new Promise<void>(resolve => { release = resolve; });
  let writes = 0;
  const store = new DraftStore(null, async draft => {
   writes++;
   if (draft === null) await cleanup;
   disk = draft;
  });
  store.edit("old", "daily", "");
  const old = await store.prepareArchive("2026-11-29.md", "12:00:00", "daily");
  const clearing = store.clearIfUnchanged(old);
  store.edit("new", "daily", "");
  release();
  await clearing;
  expect(disk?.content).toBe("new");
  expect(writes).toBeGreaterThan(2);
 });
 it("retains its draft and reports failure when persistence fails", async () => {
  const store = new DraftStore(null, async () => { throw new Error("disk full"); });
  store.edit("important", "daily", "");
  await expect(store.flush()).rejects.toThrow("disk full");
  expect(store.current?.content).toBe("important");
 });
 it("persists an archive target so a retry after midnight uses the original file", async () => {
  let disk: any = null;
  const store = new DraftStore(null, async draft => { disk = draft; });
  store.edit("before midnight", "daily", "Logs");
  await store.prepareArchive("Logs/2026-11-29.md", "23:59:59", "daily");
  const recovered = new DraftStore(disk, async draft => { disk = draft; });
  const prepared = await recovered.prepareArchive("Logs/2026-11-30.md", "00:01:00", "daily");
  expect(prepared.archivePath).toBe("Logs/2026-11-29.md");
  expect(prepared.archiveTime).toBe("23:59:59");
 });
 it("persists the original ISO archive time across retries", async () => {
  let disk: any = null;
  const store = new DraftStore(null, async draft => { disk = draft; });
  store.edit("idea", "note", "Inbox.md");
  const timestamp = "2026-12-04T09:10:11.123Z";
  const prepared = await store.prepareArchive("Inbox.md", "17:10:11", "note", timestamp);
  const recovered = new DraftStore(disk, async draft => { disk = draft; });

  const retried = await recovered.prepareArchive("Other.md", "18:00:00", "daily", "2026-12-04T10:00:00.000Z");

  expect(prepared.archiveTimestamp).toBe(timestamp);
  expect(retried.archivePath).toBe("Inbox.md");
  expect(retried.archiveTime).toBe("17:10:11");
  expect(retried.archiveTimestamp).toBe(timestamp);
 });
 it("retains the draft when clearing an archived entry fails", async () => {
  let disk: any = null;
  const store = new DraftStore(null, async draft => { if (!draft) throw new Error("disk full"); disk = draft; });
  store.edit("important", "daily", "");
  const draft = await store.prepareArchive("2026-11-29.md", "12:00:00", "daily");
  await expect(store.clearIfUnchanged(draft)).rejects.toThrow("disk full");
  expect(store.current?.content).toBe("important");
  expect(disk.archivePath).toBe("2026-11-29.md");
 });
});
