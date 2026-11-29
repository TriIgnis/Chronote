// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from "vitest";
import { CaptureView } from "../src/capture";
import { DraftStore, type DraftRecord } from "../src/storage/DraftStore";

beforeAll(() => {
 const proto = HTMLElement.prototype as any;
 proto.empty = function () { this.replaceChildren(); };
 proto.addClass = function (name: string) { this.classList.add(name); };
 proto.setText = function (text: string) { this.textContent = text; };
 proto.createEl = function (tag: string, options: any = {}) {
  const element = document.createElement(tag);
  if (options.text) element.textContent = options.text;
  if (options.cls) element.className = options.cls;
  if (options.attr) for (const [key, value] of Object.entries(options.attr)) element.setAttribute(key, String(value));
  this.appendChild(element); return element;
 };
 proto.createDiv = function (options: any) { return this.createEl("div", options); };
});
const settings = { captureMode: "daily" as const, logFolder: "Logs", targetNote: "Inbox.md", newNoteFolderPath: "Notes" };
const app = { vault: { getName: () => "Vault" } } as any;
const savedDraft: DraftRecord = { schemaVersion: 1, draftId: "id", content: "恢复的内容", createdAt: "2026-01-01", updatedAt: "2026-01-01", targetMode: "daily", targetPath: "Logs" };

describe("capture view drafts", () => {
 it("restores an unfinished draft without archiving it", async () => {
  const write = vi.fn(async () => {});
  const view = new CaptureView({} as never, app, () => settings, new DraftStore(savedDraft, write));
  await view.onOpen();
  expect(view.contentEl.querySelector("textarea")?.value).toBe("恢复的内容");
  expect(view.contentEl.textContent).toContain("已恢复未归档草稿");
  expect(write).not.toHaveBeenCalled();
 });
 it("updates the displayed destination when settings change", async () => {
  let selected = { ...settings } as typeof settings | { captureMode: "note"; logFolder: string; targetNote: string; newNoteFolderPath: string };
  const view = new CaptureView({} as never, app, () => selected, new DraftStore(null, async () => {}));
  await view.onOpen();
  selected = { ...settings, captureMode: "note", targetNote: "Work.md" };
  view.refreshTarget();
  expect(view.contentEl.textContent).toContain("指定笔记 · Work.md");
 });
 it("persists edits after the debounce without creating an archive", async () => {
  vi.useFakeTimers();
  let disk: DraftRecord | null = null;
  const store = new DraftStore(null, async draft => { disk = draft; });
  const view = new CaptureView({} as never, app, () => settings, store);
  await view.onOpen();
  const editor = view.contentEl.querySelector("textarea")!;
  editor.value = "新的想法";
  editor.dispatchEvent(new Event("input", { bubbles: true }));
  expect(view.contentEl.querySelector(".chronote-status")?.getAttribute("data-state")).toBe("editing");
  await vi.advanceTimersByTimeAsync(700);
  expect(disk).toMatchObject({ content: "新的想法" });
  expect(view.contentEl.textContent).toContain("草稿已保存");
  expect(view.contentEl.querySelector(".chronote-status")?.getAttribute("data-state")).toBe("saved");
  vi.useRealTimers();
 });
 it("shows that a draft write is in progress until it succeeds", async () => {
  vi.useFakeTimers();
  let release!: () => void;
  const write = new Promise<void>(resolve => { release = resolve; });
  const store = new DraftStore(null, async () => { await write; });
  const view = new CaptureView({} as never, app, () => settings, store);
  await view.onOpen();
  const editor = view.contentEl.querySelector("textarea")!;
  editor.value = "内容";
  editor.dispatchEvent(new Event("input", { bubbles: true }));
  await vi.advanceTimersByTimeAsync(700);
  expect(view.contentEl.textContent).toContain("正在保存草稿");
  release();
  await vi.advanceTimersByTimeAsync(0);
  expect(view.contentEl.textContent).toContain("草稿已保存");
  vi.useRealTimers();
 });
 it("flushes recent input when the view closes before the debounce", async () => {
  let disk: DraftRecord | null = null;
  const store = new DraftStore(null, async draft => { disk = draft; });
  const view = new CaptureView({} as never, app, () => settings, store);
  await view.onOpen();
  const editor = view.contentEl.querySelector("textarea")!;
  editor.value = "还没过防抖时间";
  editor.dispatchEvent(new Event("input", { bubbles: true }));
  await view.onClose();
  expect(disk).toMatchObject({ content: "还没过防抖时间" });
 });
 it("does not archive while an input method is composing", async () => {
  const store = new DraftStore(null, async () => {});
  const view = new CaptureView({} as never, app, () => settings, store);
  await view.onOpen();
  const editor = view.contentEl.querySelector("textarea")!;
  editor.value = "中文";
  editor.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, isComposing: true, bubbles: true }));
  expect(store.current).toBeNull();
  expect(editor.value).toBe("中文");
 });
 it("keeps input and a recoverable draft if archive creation fails", async () => {
  let disk: DraftRecord | null = null;
  const store = new DraftStore(null, async draft => { disk = draft; });
  const failingApp = { vault: { getName: () => "Vault", getAbstractFileByPath: () => null,
   createFolder: async () => {}, create: async () => { throw new Error("磁盘已满"); } } } as any;
  const view = new CaptureView({} as never, failingApp, () => settings, store);
  await view.onOpen();
  const editor = view.contentEl.querySelector("textarea")!;
  editor.value = "重要的内容";
  editor.dispatchEvent(new Event("input", { bubbles: true }));
  view.contentEl.querySelector("button")!.click();
  await vi.waitFor(() => expect(view.contentEl.textContent).toContain("磁盘已满"));
  expect(view.contentEl.querySelector(".chronote-status")?.getAttribute("data-state")).toBe("error");
  expect(editor.value).toBe("重要的内容");
  expect(disk).toMatchObject({ content: "重要的内容", archivePath: expect.any(String) });
 });
});
