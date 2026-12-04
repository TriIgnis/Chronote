import { describe, expect, it, vi } from "vitest";
import { MarkdownView, TFile } from "obsidian";
import Chronote from "../main.ts";
import { HistoryIndexer } from "../src/history/HistoryIndexer";

const recordId = "f4ed7bd6-93c1-4dc0-bb53-76c29c7d1e3c";

function file(path: string): TFile {
 return Object.assign(new TFile(), { path });
}

function sourceFixture(path = "Inbox.md") {
 const contents: Record<string, string> = {
  [path]: `<!-- chronote:${recordId} -->\n## 09:10:11\n\nOriginal record\n`,
 };
 const files: Record<string, TFile> = { [path]: file(path) };
 const editor = { setCursor: vi.fn(), scrollIntoView: vi.fn(), focus: vi.fn() };
 const view = new MarkdownView(editor);
 const refs = new Map<object, unknown>();
 const leaf = {
  view,
  openFile: vi.fn(async (opened: TFile) => { leaf.openedFile = opened; }),
  setViewState: vi.fn(async () => {}),
  openedFile: null as TFile | null,
 };
 const app = {
  vault: {
   getMarkdownFiles: () => Object.values(files),
   cachedRead: async (item: TFile) => contents[item.path],
   getAbstractFileByPath: (itemPath: string) => files[itemPath] ?? null,
   on: (_event: string, _callback: (...args: any[]) => void) => { const ref = {}; refs.set(ref, _callback); return ref; },
   offref: (ref: object) => refs.delete(ref),
  },
  workspace: {
   getLeaf: () => leaf,
   revealLeaf: vi.fn(async () => {}),
  },
 };
 const indexer = new HistoryIndexer(app as never);
 const plugin = Object.assign(new Chronote(), { app, historyIndexer: indexer });
 return { app, contents, files, editor, view, leaf, indexer, plugin };
}

describe("History source navigation", () => {
 it("reconfirms the UUID location after the source content moves", async () => {
  const fixture = sourceFixture();
  await fixture.indexer.initialize();
  const record = fixture.indexer.getById(recordId)!;
  fixture.contents["Inbox.md"] = [
   "# New introduction",
   "Line two",
   "Line three",
   `<!-- chronote:${recordId} -->`,
   "## 09:10:11",
   "",
   "Original record",
  ].join("\n");

  await (fixture.plugin as any).openHistorySource(record);

  expect(fixture.leaf.openFile).toHaveBeenCalledWith(fixture.files["Inbox.md"]);
  expect(fixture.editor.setCursor).toHaveBeenCalledWith({ line: 3, ch: 0 });
  expect(fixture.editor.scrollIntoView).toHaveBeenCalledWith({ from: { line: 3, ch: 0 }, to: { line: 3, ch: 0 } }, true);
  expect(fixture.editor.focus).toHaveBeenCalledOnce();
 });

 it("finds a record in its renamed file before navigating", async () => {
  const fixture = sourceFixture("Old.md");
  await fixture.indexer.initialize();
  const staleRecord = fixture.indexer.getById(recordId)!;
  fixture.contents["New.md"] = fixture.contents["Old.md"];
  fixture.files["New.md"] = file("New.md");
  delete fixture.contents["Old.md"];
  delete fixture.files["Old.md"];
  await fixture.indexer.renameFile(fixture.files["New.md"], "Old.md");

  await (fixture.plugin as any).openHistorySource(staleRecord);

  expect(fixture.leaf.openFile).toHaveBeenCalledWith(fixture.files["New.md"]);
  expect(fixture.editor.setCursor).toHaveBeenCalledWith({ line: 0, ch: 0 });
 });

 it("finds a moved UUID before the Vault rename event updates the index", async () => {
  const fixture = sourceFixture("Old.md");
  await fixture.indexer.initialize();
  const staleRecord = fixture.indexer.getById(recordId)!;
  fixture.contents["New.md"] = fixture.contents["Old.md"];
  fixture.files["New.md"] = file("New.md");
  delete fixture.contents["Old.md"];
  delete fixture.files["Old.md"];

  await (fixture.plugin as any).openHistorySource(staleRecord);

  expect(fixture.indexer.getById(recordId)?.filePath).toBe("Old.md");
  expect(fixture.leaf.openFile).toHaveBeenCalledWith(fixture.files["New.md"]);
 });

 it("reports a missing UUID without opening an outdated location", async () => {
  const fixture = sourceFixture();
  await fixture.indexer.initialize();
  const staleRecord = fixture.indexer.getById(recordId)!;
  fixture.contents["Inbox.md"] = "The record marker was removed.";

  await expect((fixture.plugin as any).openHistorySource(staleRecord)).rejects.toThrow("记录已移动或不存在");

  expect(fixture.leaf.openFile).not.toHaveBeenCalled();
 });
});
