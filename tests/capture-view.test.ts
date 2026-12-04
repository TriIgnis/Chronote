// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from "vitest";
import { EditorView } from "@codemirror/view";
import { CaptureView } from "../src/capture";
import type { CaptureViewSettings } from "../src/core/types";
import { DraftStore, type DraftRecord } from "../src/storage/DraftStore";

beforeAll(() => {
 const rangeProto = Range.prototype as any;
 if (!rangeProto.getClientRects) rangeProto.getClientRects = () => [];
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
const settings: CaptureViewSettings = { theme: "paper", captureMode: "daily", logFolder: "Logs", targetNote: "Inbox.md", newNoteFolderPath: "Notes", autoStartBall: true, ballExecutable: "Chronote.exe", alwaysOnTop: true, hideTabBar: false, opacity: 1 };
const app = { vault: { getName: () => "Vault" } } as any;
const savedDraft: DraftRecord = { schemaVersion: 1, draftId: "id", content: "恢复的内容", createdAt: "2026-01-01", updatedAt: "2026-01-01", targetMode: "daily", targetPath: "Logs" };

function editorFor(view: CaptureView): EditorView {
 const container = view.contentEl.querySelector<HTMLElement>(".chronote-editor")!;
 return EditorView.findFromDOM(container)!;
}

function typeText(editor: EditorView, content: string) {
 editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: content } });
}

describe("capture view drafts", () => {
 it("keeps the editor between the header and the capture controls", async () => {
  const view = new CaptureView({} as never, app, () => settings, new DraftStore(null, async () => {}));
  await view.onOpen();
  const card = view.contentEl.querySelector(".chronote-card")!;
  const editor = card.querySelector(".chronote-editor")!;
  const footer = card.querySelector(".chronote-footer")!;
  expect(card.querySelector(".chronote-heading")).not.toBeNull();
  expect(editor.nextElementSibling).toBe(footer);
  expect(footer.querySelector(".chronote-footer-target")?.textContent).toBe("保存至 Logs");
  expect(footer.querySelector('[role="status"]')).not.toBeNull();
  expect(footer.querySelector<HTMLButtonElement>('button[aria-label="记录类型"]')?.disabled).toBe(true);
  expect(footer.querySelector<HTMLButtonElement>('button[aria-label="模板"]')?.disabled).toBe(true);
  await view.onClose();
 });

 it("applies a saved theme without reinitializing the live editor", async () => {
  let selected = { ...settings };
  const view = new CaptureView({} as never, app, () => selected, new DraftStore(savedDraft, async () => {}), {
   updateSettings: async patch => { selected = { ...selected, ...patch }; }, startBall: () => {},
  });
  await view.onOpen();
  const editor = editorFor(view);
  expect(view.contentEl.dataset.theme).toBe("paper");
  view.contentEl.querySelector<HTMLButtonElement>(".chronote-settings-trigger")!.click();
  const theme = view.contentEl.querySelector<HTMLSelectElement>('select[aria-label="速记主题"]')!;
  theme.value = "midnight";
  theme.dispatchEvent(new Event("change", { bubbles: true }));
  await vi.waitFor(() => expect(view.contentEl.dataset.theme).toBe("midnight"));
  expect(editorFor(view)).toBe(editor);
  expect(editor.state.doc.toString()).toBe(savedDraft.content);
  await view.onClose();
 });

 it("rolls back the theme selector when settings storage rejects the change", async () => {
  const view = new CaptureView({} as never, app, () => settings, new DraftStore(null, async () => {}), {
   updateSettings: async () => { throw new Error("写入失败"); }, startBall: () => {},
  });
  await view.onOpen();
  view.contentEl.querySelector<HTMLButtonElement>(".chronote-settings-trigger")!.click();
  const theme = view.contentEl.querySelector<HTMLSelectElement>('select[aria-label="速记主题"]')!;
  theme.value = "midnight";
  theme.dispatchEvent(new Event("change", { bubbles: true }));
  await vi.waitFor(() => expect(theme.value).toBe("paper"));
  expect(view.contentEl.dataset.theme).toBe("paper");
  expect(view.contentEl.querySelector('[role="status"]')?.textContent).toContain("设置保存失败");
  await view.onClose();
 });

 it("renders a restored Markdown draft in the editing surface while leaving its source intact", async () => {
  const content = "# 工作记录\n\n今天完成了 **实验** 和 *复核*。";
  const store = new DraftStore({ ...savedDraft, content }, async () => {});
  const view = new CaptureView({} as never, app, () => settings, store);
  await view.onOpen();
  const surface = view.contentEl.querySelector("[role='textbox'][aria-label='记录内容']");
  expect(surface?.querySelector(".cm-atomic-h1")?.textContent).toContain("工作记录");
  expect(surface?.querySelector(".cm-atomic-strong")?.textContent).toBe("实验");
  expect(surface?.querySelector(".cm-atomic-em")?.textContent).toBe("复核");
  expect(store.current?.content).toBe(content);
  await view.onClose();
 });

 it("keeps History and settings actions in the card header", async () => {
  const view = new CaptureView({} as never, app, () => settings, new DraftStore(null, async () => {}));
  await view.onOpen();
  const actions = view.contentEl.querySelectorAll(".chronote-heading button");
  expect(Array.from(actions, button => button.getAttribute("aria-label"))).toEqual([
   "打开 Chronote History", "悬浮球和窗口设置",
  ]);
 });

 it("opens and closes the popup settings panel accessibly", async () => {
  const view = new CaptureView({} as never, app, () => settings, new DraftStore(null, async () => {}), {
   updateSettings: async () => {}, startBall: () => {},
  });
  await view.onOpen();
  const trigger = view.contentEl.querySelector<HTMLButtonElement>("[aria-label='悬浮球和窗口设置']")!;
  const panel = view.contentEl.querySelector<HTMLElement>("[aria-label='悬浮球和窗口设置面板']")!;
  expect(trigger.getAttribute("aria-controls")).toBe(panel.id);
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  expect(panel.getAttribute("role")).toBe("region");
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
  const autoHide = view.contentEl.querySelector<HTMLInputElement>("[aria-label='归档后自动收起']")!;
  expect(autoHide.checked).toBe(false);
  autoHide.checked = true;
  autoHide.dispatchEvent(new Event("change", { bubbles: true }));
  const motion = view.contentEl.querySelector<HTMLSelectElement>("[aria-label='窗口动效']")!;
  expect(motion.value).toBe("system");
  motion.value = "off";
  motion.dispatchEvent(new Event("change", { bubbles: true }));
  expect(updateSettings.mock.calls.map(([patch]) => patch)).toEqual([
   { autoStartBall: false }, { ballExecutable: "D:/Apps/Chronote.exe" }, { alwaysOnTop: false },
   { opacity: 0.7 }, { autoHideAfterArchive: true }, { windowMotion: "off" },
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
  expect(editorFor(view).state.doc.toString()).toBe("恢复的内容");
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
  const editor = editorFor(view);
  typeText(editor, "新的想法");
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
  const editor = editorFor(view);
  typeText(editor, "内容");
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
  const editor = editorFor(view);
  typeText(editor, "还没过防抖时间");
  await view.onClose();
  expect(disk).toMatchObject({ content: "还没过防抖时间" });
 });
 it("does not archive while an input method is composing", async () => {
  const store = new DraftStore(null, async () => {});
  const view = new CaptureView({} as never, app, () => settings, store);
  await view.onOpen();
  const editor = editorFor(view);
  editor.contentDOM.dispatchEvent(new CompositionEvent("compositionstart"));
  typeText(editor, "中文");
  for (const isComposing of [true, false]) {
   const event = new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, isComposing, cancelable: true });
   Object.defineProperty(event, "target", { value: editor.contentDOM });
   view.scope?.handle(event);
   expect(event.defaultPrevented).toBe(false);
  }
  expect(store.current?.archivePath).toBeUndefined();
  expect(editor.state.doc.toString()).toContain("中文");
  await view.onClose();
 });
 it("opens Chronote History from the Capture header", async () => {
  const openHistory = vi.fn();
  const view = new CaptureView({} as never, app, () => settings, new DraftStore(null, async () => {}), {
   updateSettings: async () => {}, startBall: () => {}, openHistory,
  });
  await view.onOpen();

  view.contentEl.querySelector<HTMLButtonElement>("[aria-label='打开 Chronote History']")?.click();

  expect(openHistory).toHaveBeenCalledOnce();
  await view.onClose();
 });
 it("marks native bounds motion for compositor-friendly card animation", async () => {
  const view = new CaptureView({} as never, app, () => settings, new DraftStore(null, async () => {}));
  await view.onOpen();
  const card = view.contentEl.querySelector<HTMLElement>(".chronote-card")!;
  const heading = card.querySelector<HTMLElement>(".chronote-heading")!;
  const editor = card.querySelector<HTMLElement>(".chronote-editor")!;
  const footer = card.querySelector<HTMLElement>(".chronote-footer")!;
  vi.spyOn(heading, "getBoundingClientRect").mockReturnValue({ height: 58 } as DOMRect);
  vi.spyOn(editor, "getBoundingClientRect").mockReturnValue({ height: 274 } as DOMRect);
  vi.spyOn(footer, "getBoundingClientRect").mockReturnValue({ height: 62 } as DOMRect);

  view.setWindowTransition("opening", true, 300, { width: 440, height: 380 });

  expect(card.dataset.nativeMotion).toBe("true");
  expect(card.classList.contains("has-native-motion")).toBe(true);
  expect(card.classList.contains("is-opening")).toBe(true);
  expect(card.style.getPropertyValue("--chronote-motion-heading-height")).toBe("58px");
  expect(card.style.getPropertyValue("--chronote-motion-editor-height")).toBe("274px");
  expect(card.style.getPropertyValue("--chronote-motion-footer-height")).toBe("62px");
  view.setWindowTransition("opening", true, 300, { width: 76, height: 76 });
  expect(card.style.getPropertyValue("--chronote-motion-editor-height")).toBe("274px");

  view.setWindowTransition(null);

  expect(card.dataset.nativeMotion).toBeUndefined();
  expect(card.classList.contains("has-native-motion")).toBe(false);
  expect(card.classList.contains("is-opening")).toBe(false);
  expect(card.style.getPropertyValue("--chronote-motion-editor-height")).toBe("");
  await view.onClose();
 });
 it.each([
  { trigger: "button", autoHideAfterArchive: undefined, shouldHide: false },
  { trigger: "button", autoHideAfterArchive: false, shouldHide: false },
  { trigger: "button", autoHideAfterArchive: true, shouldHide: true },
  { trigger: "Ctrl+Enter", autoHideAfterArchive: true, shouldHide: true },
  { trigger: "Cmd+Enter", autoHideAfterArchive: true, shouldHide: true },
 ])("handles archive via $trigger with auto hide set to $autoHideAfterArchive", async ({ trigger, autoHideAfterArchive, shouldHide }) => {
  const create = vi.fn(async (path: string, _content: string) => ({ path }));
  const vaultApp = { vault: { getName: () => "Vault", getAbstractFileByPath: () => null, create } } as any;
  let finishCleanup!: () => void;
  const cleaning = new Promise<void>(resolve => { finishCleanup = resolve; });
  const write = vi.fn(async (draft: DraftRecord | null) => { if (draft === null) await cleaning; });
  const store = new DraftStore(savedDraft, write);
  const hidePopout = vi.fn(() => true);
  const view = new CaptureView({} as never, vaultApp, () => ({
   ...settings, captureMode: "note", autoHideAfterArchive,
  }), store, { updateSettings: async () => {}, startBall: () => {}, hidePopout });
  await view.onOpen();
  const editor = editorFor(view);
  const button = view.contentEl.querySelector<HTMLButtonElement>(".chronote-footer-actions button")!;
  try {
   if (trigger === "button") button.click();
   else {
    // Obsidian's view scope handles the shortcut before DOM keydown listeners.
    const event = new KeyboardEvent("keydown", {
     key: "Enter", ctrlKey: trigger === "Ctrl+Enter", metaKey: trigger === "Cmd+Enter", cancelable: true,
    });
    Object.defineProperty(event, "target", { value: editor.contentDOM });
    view.scope?.handle(event);
    expect(event.defaultPrevented).toBe(true);
   }
   await vi.waitFor(() => expect(write).toHaveBeenCalledWith(null));
   expect(create).toHaveBeenCalledWith("Inbox.md", expect.stringContaining(savedDraft.content));
   expect(hidePopout).not.toHaveBeenCalled();
   finishCleanup();
   await vi.waitFor(() => expect(button.disabled).toBe(false));
   expect(store.current).toBeNull();
   expect(editor.state.doc.toString()).toBe("");
   expect(hidePopout).toHaveBeenCalledTimes(shouldHide ? 1 : 0);
  } finally {
   finishCleanup();
   await view.onClose();
  }
 });
 it("keeps input and a recoverable draft open if archive creation fails", async () => {
  let disk: DraftRecord | null = null;
  const store = new DraftStore(null, async draft => { disk = draft; });
  const failingApp = { vault: { getName: () => "Vault", getAbstractFileByPath: () => null,
   createFolder: async () => {}, create: async () => { throw new Error("磁盘已满"); } } } as any;
  const hidePopout = vi.fn(() => true);
  const view = new CaptureView({} as never, failingApp, () => ({ ...settings, autoHideAfterArchive: true }), store, {
   updateSettings: async () => {}, startBall: () => {}, hidePopout,
  });
  await view.onOpen();
  const editor = editorFor(view);
  typeText(editor, "重要的内容");
  view.contentEl.querySelector<HTMLButtonElement>(".chronote-footer-actions button")!.click();
  await vi.waitFor(() => expect(view.contentEl.textContent).toContain("磁盘已满"));
  expect(view.contentEl.querySelector(".chronote-status")?.getAttribute("data-state")).toBe("error");
  expect(editor.state.doc.toString()).toBe("重要的内容");
  expect(disk).toMatchObject({ content: "重要的内容", archivePath: expect.any(String) });
  expect(hidePopout).not.toHaveBeenCalled();
 });
});
