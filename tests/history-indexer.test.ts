import { describe, expect, it, vi } from "vitest";
import { TFile, TFolder } from "obsidian";
import { HistoryIndexer } from "../src/history/HistoryIndexer";

const firstId = "f4ed7bd6-93c1-4dc0-bb53-76c29c7d1e3c";
const secondId = "0a1c2e84-c205-43aa-9dd4-8a196acdb4f4";

function file(path: string): TFile {
 return Object.assign(new TFile(), { path });
}

function vaultFixture(contents: Record<string, string>) {
 const files = Object.keys(contents).map(file);
 const read = vi.fn(async (item: TFile) => contents[item.path]);
 const listeners = new Map<string, Array<(...args: any[]) => void>>();
 const refs = new Map<object, { event: string; callback: (...args: any[]) => void }>();
 const vault = {
  getMarkdownFiles: () => files,
  cachedRead: read,
  on(event: string, callback: (...args: any[]) => void) {
   const ref = {};
   const eventListeners = listeners.get(event) ?? [];
   eventListeners.push(callback);
   listeners.set(event, eventListeners);
   refs.set(ref, { event, callback });
   return ref;
  },
  offref(ref: object) {
   const registered = refs.get(ref);
   if (!registered) return;
   listeners.set(registered.event, (listeners.get(registered.event) ?? [])
    .filter(callback => callback !== registered.callback));
   refs.delete(ref);
  },
 };
 const app = { vault } as never;
 return {
  app, files, read, contents,
  emit(event: string, ...args: unknown[]) {
   for (const callback of listeners.get(event) ?? []) callback(...args);
  },
  listenerCount() { return [...listeners.values()].reduce((total, eventListeners) => total + eventListeners.length, 0); },
 };
}

describe("HistoryIndexer", () => {
 it("builds one sorted index from Chronote records in any Markdown file only once", async () => {
  const fixture = vaultFixture({
   "Inbox.md": `<!-- chronote:${firstId} -->\n## 09:00:00\n\nInbox record\n`,
   "Research/2026-12-04.md": `<!-- chronote:${secondId} -->\n## 10:00:00\n\nLog record\n`,
   "Normal note.md": "No Chronote records here.",
  });
  const indexer = new HistoryIndexer(fixture.app);

  await indexer.initialize();
  const records = indexer.getRecords();
  await indexer.initialize();

  expect(records.map(record => record.id)).toEqual([secondId, firstId]);
  expect(records.map(record => record.filePath)).toEqual(["Research/2026-12-04.md", "Inbox.md"]);
  expect(indexer.getById(firstId)?.filePath).toBe("Inbox.md");
  expect(indexer.getByFile("Normal note.md")).toEqual([]);
  expect(fixture.read).toHaveBeenCalledTimes(3);
 });

 it("deduplicates UUID copies across files deterministically", async () => {
  const fixture = vaultFixture({
   "z-copy.md": `<!-- chronote:${firstId} -->\n## 10:00:00\n\nCopied content\n`,
   "a-original.md": `<!-- chronote:${firstId} -->\n## 09:00:00\n\nOriginal content\n`,
  });
  const indexer = new HistoryIndexer(fixture.app);
  await indexer.initialize();

  expect(indexer.getRecords()).toHaveLength(1);
  expect(indexer.getById(firstId)?.filePath).toBe("a-original.md");
 });

 it("keeps dated records ahead of older timestamped records when time is missing", async () => {
  const fixture = vaultFixture({
   "Logs/2026-12-04.md": `<!-- chronote:${firstId} -->\n\nDate without a time\n`,
   "Logs/2026-12-03.md": `<!-- chronote:${secondId} -->\n## 23:59:59\n\nPrevious day\n`,
  });
  const indexer = new HistoryIndexer(fixture.app);
  await indexer.initialize();

  expect(indexer.getRecords().map(record => record.id)).toEqual([firstId, secondId]);
 });

 it("updates, renames, and removes only the affected file records", async () => {
  const fixture = vaultFixture({
   "Inbox.md": `<!-- chronote:${firstId} -->\n## 09:00:00\n\nOld version\n`,
   "Other.md": `<!-- chronote:${secondId} -->\n## 10:00:00\n\nKeep this\n`,
  });
  const indexer = new HistoryIndexer(fixture.app);
  await indexer.initialize();

  fixture.contents["Inbox.md"] = `<!-- chronote:${firstId} -->\n## 09:00:00\n\nUpdated version\n`;
  await indexer.indexFile(file("Inbox.md"));
  expect(indexer.getById(firstId)?.content).toContain("Updated version");

  fixture.contents["Moved.md"] = fixture.contents["Inbox.md"];
  await indexer.renameFile(file("Moved.md"), "Inbox.md");
  expect(indexer.getById(firstId)?.filePath).toBe("Moved.md");
  expect(indexer.getByFile("Inbox.md")).toEqual([]);

  indexer.removePath("Moved.md");
  expect(indexer.getById(firstId)).toBeNull();
  expect(indexer.getById(secondId)?.content).toContain("Keep this");
 });

 it("yields between scan batches and reports initial progress", async () => {
  const entries = Object.fromEntries(Array.from({ length: 10 }, (_, index) => {
   const id = `${String(index).padStart(8, "0")}-93c1-4dc0-bb53-76c29c7d1e3c`;
   return [`Notes/${index}.md`, `<!-- chronote:${id} -->\n## 09:00:00\n\nRecord ${index}\n`];
  }));
  const fixture = vaultFixture(entries);
  const indexer = new HistoryIndexer(fixture.app, 3);
  const progress: Array<[number, number, boolean]> = [];

  await indexer.initialize(value => progress.push([value.indexed, value.total, value.complete]));

  expect(progress).toEqual([
   [0, 10, false],
   [3, 10, false],
   [6, 10, false],
   [9, 10, false],
   [10, 10, true],
  ]);
  expect(indexer.getRecords()).toHaveLength(10);
 });

 it("tracks Vault changes and releases event listeners when disposed", async () => {
  const fixture = vaultFixture({
   "Inbox.md": `<!-- chronote:${firstId} -->\n## 09:00:00\n\nOriginal\n`,
  });
  const indexer = new HistoryIndexer(fixture.app);
  await indexer.initialize();

  fixture.contents["Inbox.md"] = `<!-- chronote:${firstId} -->\n## 09:00:00\n\nModified\n`;
  fixture.emit("modify", file("Inbox.md"));
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(indexer.getById(firstId)?.content).toContain("Modified");

  fixture.contents["Moved.md"] = fixture.contents["Inbox.md"];
  fixture.emit("rename", file("Moved.md"), "Inbox.md");
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(indexer.getById(firstId)?.filePath).toBe("Moved.md");

  fixture.emit("delete", file("Moved.md"));
  expect(indexer.getById(firstId)).toBeNull();

  fixture.contents["Created.md"] = `<!-- chronote:${secondId} -->\n## 10:00:00\n\nCreated\n`;
  fixture.emit("create", file("Created.md"));
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(indexer.getById(secondId)?.filePath).toBe("Created.md");

  indexer.dispose();
  expect(fixture.listenerCount()).toBe(0);
  fixture.contents["Later.md"] = `<!-- chronote:${firstId} -->\n## 11:00:00\n\nLater\n`;
  fixture.emit("create", file("Later.md"));
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(indexer.getById(firstId)).toBeNull();
 });

 it("keeps the last indexed record visible when a refresh read fails", async () => {
  const fixture = vaultFixture({
   "Inbox.md": `<!-- chronote:${firstId} -->\n## 09:00:00\n\nOriginal\n`,
  });
  const indexer = new HistoryIndexer(fixture.app);
  await indexer.initialize();
  let failRead = true;
  fixture.read.mockImplementation(async item => {
   if (failRead) throw new Error("temporary read failure");
   return fixture.contents[item.path];
  });

  fixture.contents["Inbox.md"] = `<!-- chronote:${firstId} -->\n## 09:00:00\n\nModified\n`;
  await expect(indexer.indexFile(file("Inbox.md"))).rejects.toThrow("temporary read failure");
  expect(indexer.getById(firstId)?.content).toContain("Original");

  failRead = false;
  await indexer.indexFile(file("Inbox.md"));
  expect(indexer.getById(firstId)?.content).toContain("Modified");
 });

 it("stops a batched Vault scan after disposal", async () => {
  const fixture = vaultFixture({
   "One.md": `<!-- chronote:${firstId} -->\n## 09:00:00\n\nOne\n`,
   "Two.md": `<!-- chronote:${secondId} -->\n## 10:00:00\n\nTwo\n`,
   "Three.md": "No Chronote record.",
  });
  let release!: () => void;
  let notifyReadStarted!: () => void;
  const firstRead = new Promise<void>(resolve => { notifyReadStarted = resolve; });
  const readGate = new Promise<void>(resolve => { release = resolve; });
  fixture.read.mockImplementationOnce(async item => {
   notifyReadStarted();
   await readGate;
   return fixture.contents[item.path];
  });
  const indexer = new HistoryIndexer(fixture.app, 1);
  const initialization = indexer.initialize();

  await firstRead;
  indexer.dispose();
  release();
  await initialization;

  expect(fixture.read).toHaveBeenCalledTimes(1);
  expect(indexer.getProgress().indexed).toBe(0);
 });

 it("removes records under a deleted folder without matching sibling names", async () => {
  const fixture = vaultFixture({
   "Folder/Inbox.md": `<!-- chronote:${firstId} -->\n## 09:00:00\n\nInside folder\n`,
   "Folder/sub/Notes.md": `<!-- chronote:${secondId} -->\n## 10:00:00\n\nNested record\n`,
   "Folderish.md": `<!-- chronote:104e2a21-4cc4-4dd1-9ac6-219144d357b3 -->\n## 11:00:00\n\nSibling file\n`,
  });
  const indexer = new HistoryIndexer(fixture.app);
  await indexer.initialize();

  fixture.emit("delete", Object.assign(new TFolder(), { path: "Folder" }));

  expect(indexer.getById(firstId)).toBeNull();
  expect(indexer.getById(secondId)).toBeNull();
  expect(indexer.getById("104e2a21-4cc4-4dd1-9ac6-219144d357b3")?.filePath).toBe("Folderish.md");
 });
});
