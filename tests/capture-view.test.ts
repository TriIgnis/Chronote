// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from "vitest";
import { CaptureView } from "../src/capture";
import type { CaptureViewSettings } from "../src/core/types";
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
const settings = { captureMode: "daily" as const, logFolder: "Logs", targetNote: "Inbox.md", newNoteFolderPath: "Notes", autoStartBall: true, ballExecutable: "Chronote.exe", alwaysOnTop: true, hideTabBar: false, opacity: 1 };
const app = { vault: { getName: () => "Vault" } } as any;
const savedDraft: DraftRecord = { schemaVersion: 1, draftId: "id", content: "恢复的内容", createdAt: "2026-01-01", updatedAt: "2026-01-01", targetMode: "daily", targetPath: "Logs" };

describe("capture view drafts", () => {
 it("keeps settings as the only card header action", async () => {
  const view = new CaptureView({} as never, app, () => settings, new DraftStore(null, async () => {}));
  await view.onOpen();
  const actions = view.contentEl.querySelectorAll(".chronote-heading button");
  expect(Array.from(actions, button => button.getAttribute("aria-label"))).toEqual(["悬浮球和窗口设置"]);
 });

 it("opens and closes the popup settings panel accessibly", async () => {
  const view = new CaptureView({} as never, app, () => settings, new DraftStore(null, async () => {}), {
   updateSettings: async () => {}, startBall: () => {},
  });
  await view.onOpen();
  const trigger = view.contentEl.querySelector<HTMLButtonElement>("[aria-label='悬浮球和窗口设置']")!;
  const panel = view.contentEl.querySelector<HTMLElement>("[aria-label='悬浮球和窗口设置面板']")!;
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  expect(panel.hidden).toBe(true);
  trigger.click();
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  expect(panel.hidden).toBe(false);
  trigger.click();
  expect(panel.hidden).toBe(true);
 });
 it("routes ball and window controls through the settings callback", async () => {
  const updateSettings = vi.fn(async (_patch: Record<string, unknown>) => {});
  const startBall = vi.fn();
  const view = new CaptureView({} as never, app, () => settings, new DraftStore(null, async () => {}), { updateSettings, startBall });
  await view.onOpen();
  view.contentEl.querySelector<HTMLButtonElement>("[aria-label='悬浮球和窗口设置']")!.click();
  const enabled = view.contentEl.querySelector<HTMLInputElement>("[aria-label='随 Obsidian 启动悬浮球']")!;
  enabled.checked = false;
  enabled.dispatchEvent(new Event("change", { bubbles: true }));
  const path = view.contentEl.querySelector<HTMLInputElement>("[aria-label='悬浮球程序路径']")!;
  path.value = "D:/Apps/Chronote.exe";
  path.dispatchEvent(new Event("change", { bubbles: true }));
  view.contentEl.querySelector<HTMLButtonElement>("[aria-label='立即启动悬浮球']")!.click();
  const pin = view.contentEl.querySelector<HTMLInputElement>("[aria-label='窗口置顶']")!;
  pin.checked = false;
  pin.dispatchEvent(new Event("change", { bubbles: true }));
  const opacity = view.contentEl.querySelector<HTMLInputElement>("[aria-label='记录窗口不透明度']")!;
  opacity.value = "0.7";
  opacity.dispatchEvent(new Event("input", { bubbles: true }));
  opacity.dispatchEvent(new Event("change", { bubbles: true }));
  const motion = view.contentEl.querySelector<HTMLSelectElement>("[aria-label='窗口动效']")!;
  expect(motion.value).toBe("system");
  motion.value = "off";
  motion.dispatchEvent(new Event("change", { bubbles: true }));
  expect(updateSettings.mock.calls.map(([patch]) => patch)).toEqual([
   { autoStartBall: false }, { ballExecutable: "D:/Apps/Chronote.exe" }, { alwaysOnTop: false }, { opacity: 0.7 }, { windowMotion: "off" },
  ]);
  expect(startBall).toHaveBeenCalledOnce();
 });
 it("restores the persisted setting value when saving a popup setting fails", async () => {
  const view = new CaptureView({} as never, app, () => settings, new DraftStore(null, async () => {}), {
   updateSettings: async () => { throw new Error("写入失败"); }, startBall: () => {},
  });
  await view.onOpen();
  view.contentEl.querySelector<HTMLButtonElement>("[aria-label='悬浮球和窗口设置']")!.click();
  const path = view.contentEl.querySelector<HTMLInputElement>("[aria-label='悬浮球程序路径']")!;
  path.value = "D:/unsaved/Chronote.exe";
  path.dispatchEvent(new Event("change", { bubbles: true }));
  await vi.waitFor(() => expect(view.contentEl.querySelector(".chronote-status")?.textContent).toContain("设置保存失败"));
  expect(view.contentEl.querySelector<HTMLInputElement>("[aria-label='悬浮球程序路径']")?.value).toBe("Chronote.exe");
 });
 it("restores an unfinished draft without archiving it", async () => {
  const write = vi.fn(async () => {});
  const view = new CaptureView({} as never, app, () => settings, new DraftStore(savedDraft, write));
  await view.onOpen();
  expect(view.contentEl.querySelector("textarea")?.value).toBe("恢复的内容");
  expect(view.contentEl.textContent).toContain("已恢复未归档草稿");
  expect(write).not.toHaveBeenCalled();
 });
 it("updates the displayed destination when settings change", async () => {
  let selected: CaptureViewSettings = { ...settings };
  const view = new CaptureView({} as never, app, () => selected, new DraftStore(null, async () => {}));
  await view.onOpen();
  selected = { ...settings, captureMode: "note", targetNote: "Work.md" };
  view.refreshTarget();
  expect(view.contentEl.querySelector(".chronote-target-label")?.textContent).toBe("Vault · 指定笔记");
  expect(view.contentEl.querySelector(".chronote-footer-target")?.textContent).toBe("保存至 Work.md");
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
  editor.dispatchEvent(new CompositionEvent("compositionstart"));
  editor.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true }));
  editor.dispatchEvent(new CompositionEvent("compositionend"));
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
  view.contentEl.querySelector<HTMLButtonElement>(".chronote-footer button")!.click();
  await vi.waitFor(() => expect(view.contentEl.textContent).toContain("磁盘已满"));
  expect(view.contentEl.querySelector(".chronote-status")?.getAttribute("data-state")).toBe("error");
  expect(editor.value).toBe("重要的内容");
  expect(disk).toMatchObject({ content: "重要的内容", archivePath: expect.any(String) });
 });
});
