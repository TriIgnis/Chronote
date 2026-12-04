import { describe, expect, it } from "vitest";
import { TFile, TFolder } from "obsidian";
import { saveEntry } from "../src/storage/ArchiveService";
import type { DraftRecord } from "../src/storage/DraftStore";

function vaultFixture() {
 const entries = new Map<string, { object: TFile | TFolder; text: string }>();
 const vault = {
  getAbstractFileByPath(path: string) { return entries.get(path)?.object ?? null; },
  async createFolder(path: string) { entries.set(path, { object: new TFolder() as TFolder, text: "" }); },
  async create(path: string, text: string) {
   if (entries.has(path)) throw new Error("exists");
   const file = new TFile(); file.path = path;
   entries.set(path, { object: file, text }); return file;
  },
  async read(file: TFile) { return entries.get(file.path)!.text; },
  async process(file: TFile, fn: (text: string) => string) { const item = entries.get(file.path)!; item.text = fn(item.text); },
 };
 return { vault, entries };
}
const draft: DraftRecord = { schemaVersion: 1, draftId: "unique-draft", content: "工作记录", createdAt: "2026-11-29", updatedAt: "2026-11-29", targetMode: "daily", targetPath: "Chronote/Logs", archivePath: "Chronote/Logs/2026-11-29.md", archiveTime: "23:59:59" };

describe("Vault archive integration", () => {
 it("creates folders, writes a daily record and makes retry idempotent", async () => {
  const { vault, entries } = vaultFixture();
  await saveEntry({ vault } as never, draft);
  await saveEntry({ vault } as never, draft);
  const text = entries.get(draft.archivePath!)!.text;
  expect(text.match(/工作记录/g)).toHaveLength(1);
  expect(text).toContain("## 23:59:59");
 });
 it("appends to an existing note without overwriting its content", async () => {
  const { vault, entries } = vaultFixture();
  await vault.create("Inbox.md", "existing content\n");
  await saveEntry({ vault } as never, { ...draft, targetMode: "note", archivePath: "Inbox.md" });
  expect(entries.get("Inbox.md")!.text).toContain("existing content\n\n");
  expect(entries.get("Inbox.md")!.text).toContain("工作记录");
 });
 it("creates a new note and can safely retry it", async () => {
  const { vault, entries } = vaultFixture();
  const newDraft = { ...draft, targetMode: "new" as const, archivePath: "Notes/new.md" };
  await saveEntry({ vault } as never, newDraft);
  await saveEntry({ vault } as never, newDraft);
  expect(entries.get("Notes/new.md")!.text.match(/工作记录/g)).toHaveLength(1);
 });
 it("writes the prepared ISO timestamp so History can recover it after a retry", async () => {
  const { vault, entries } = vaultFixture();
  const timestamp = "2026-11-29T15:59:59.321Z";
  const timestampedDraft = { ...draft, archiveTimestamp: timestamp };

  await saveEntry({ vault } as never, timestampedDraft);
  await saveEntry({ vault } as never, timestampedDraft);

  const text = entries.get(draft.archivePath!)!.text;
  expect(text.match(/chronote-time:2026-11-29T15:59:59\.321Z/g)).toHaveLength(1);
  expect(text.match(/工作记录/g)).toHaveLength(1);
 });
 it("keeps both records when separate drafts target the same daily file", async () => {
  const { vault, entries } = vaultFixture();
  await Promise.all([
   saveEntry({ vault } as never, { ...draft, draftId: "first", content: "first entry" }),
   saveEntry({ vault } as never, { ...draft, draftId: "second", content: "second entry" }),
  ]);
  const text = entries.get(draft.archivePath!)!.text;
  expect(text).toContain("first entry");
  expect(text).toContain("second entry");
 });
 it("never overwrites a conflicting new-note file", async () => {
  const { vault } = vaultFixture();
  await vault.create("collision.md", "existing");
  await expect(saveEntry({ vault } as never, { ...draft, targetMode: "new", archivePath: "collision.md" })).rejects.toThrow("目标文件已存在");
  expect(await vault.read(vault.getAbstractFileByPath("collision.md") as TFile)).toBe("existing");
 });
 it("rejects an absolute target even if a draft was modified externally", async () => {
  const { vault } = vaultFixture();
  for (const path of ["/outside.md", "C:\\outside.md", "../outside.md", "dir/../../outside.md"]) {
   await expect(saveEntry({ vault } as never, { ...draft, archivePath: path })).rejects.toThrow();
  }
 });
 it("does not overwrite a file blocking creation of a folder", async () => {
  const { vault } = vaultFixture();
  const blocker = await vault.create("Chronote", "keep me");
  await expect(saveEntry({ vault } as never, draft)).rejects.toThrow("不是文件夹");
  expect(await vault.read(blocker)).toBe("keep me");
 });
});
