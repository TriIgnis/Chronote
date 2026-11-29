import { App, ItemView, Notice, WorkspaceLeaf } from "obsidian";
import { DraftStore } from "./storage/DraftStore";
import { CaptureSettings } from "./core/types";
import { archivePath, localParts, saveEntry } from "./storage/ArchiveService";

export const CAPTURE_VIEW_TYPE = "chronote-capture";

export class CaptureView extends ItemView {
 private editor!: HTMLTextAreaElement;
 private status!: HTMLElement;
 private button!: HTMLButtonElement;
 private saving = false;
 constructor(leaf: WorkspaceLeaf, private vaultApp: App, private getSettings: () => CaptureSettings, private drafts: DraftStore) { super(leaf); }
 getViewType() { return CAPTURE_VIEW_TYPE; }
 getDisplayText() { return "Chronote"; }
 getIcon() { return "pencil"; }
 async onOpen() {
  const root = this.contentEl;
  root.empty();
  root.addClass("chronote-view");
  const header = root.createDiv({ cls: "chronote-heading" });
  header.createEl("h2", { text: "Chronote" });
  const settings = this.getSettings();
  const pending = this.drafts.current?.archivePath;
  const destination = settings.captureMode === "note" ? settings.targetNote : settings.captureMode === "new" ? settings.newNoteFolderPath : settings.logFolder;
  header.createEl("p", { text: pending ? `${this.vaultApp.vault.getName()} · 待完成：${pending}` : `${this.vaultApp.vault.getName()} · ${settings.captureMode === "daily" ? "每日日志" : settings.captureMode === "note" ? "指定笔记" : "新建笔记"} · ${destination || "/"}` });
  this.editor = root.createEl("textarea", { cls: "chronote-editor", attr: { placeholder: "现在在做什么？有什么想法？", "aria-label": "记录内容" } });
  const footer = root.createDiv({ cls: "chronote-footer" });
  this.status = footer.createEl("span", { cls: "chronote-status", text: "Ctrl / ⌘ + Enter 归档" });
  this.status.setAttribute("aria-live", "polite");
  this.button = footer.createEl("button", { text: "归档", cls: "mod-cta" });
  if (this.drafts.current?.content) {
   this.editor.value = this.drafts.current.content;
   this.status.setText(this.drafts.current.archivePath ? "上次归档尚未完成，请点击完成归档" : "已恢复未归档草稿");
   if (this.drafts.current.archivePath) { this.editor.readOnly = true; this.button.setText("完成归档"); }
  }
  this.drafts.onSaved = () => { this.status.setText("草稿已保存"); };
  this.drafts.onError = error => { this.status.setText(`草稿保存失败：${error instanceof Error ? error.message : String(error)}`); };
  this.registerDomEvent(this.editor, "input", () => {
   const settings = this.getSettings();
   const target = settings.captureMode === "note" ? settings.targetNote : settings.captureMode === "new" ? settings.newNoteFolderPath : settings.logFolder;
   this.drafts.edit(this.editor.value, settings.captureMode, target);
   this.status.setText("正在编辑…");
  });
  this.registerDomEvent(this.button, "click", () => { void this.save(); });
  this.registerDomEvent(this.editor, "keydown", (event: KeyboardEvent) => {
   if (!event.isComposing && event.keyCode !== 229 && (event.ctrlKey || event.metaKey) && event.key === "Enter") { event.preventDefault(); void this.save(); }
  });
  this.editor.focus();
 }
 async onClose() {
  this.drafts.onSaved = () => {};
  this.drafts.onError = () => {};
  try { await this.drafts.flush(); }
  catch (error) { console.error("Chronote: draft flush failed", error); new Notice("Chronote：草稿保存失败，请重新打开记录窗口重试。"); }
 }
 focusEditor() { this.editor?.focus(); }
 private async save() {
  if (this.saving) return;
  const text = this.editor.value;
  if (!text.trim()) { this.status.setText("先输入一些内容吧"); this.editor.focus(); return; }
  this.saving = true;
  this.button.disabled = true;
  this.editor.readOnly = true;
  this.status.setText("正在保存…");
  try {
   if (!this.drafts.current || this.drafts.current.content !== text) {
    const settings = this.getSettings();
    this.drafts.edit(text, settings.captureMode, settings.captureMode === "note" ? settings.targetNote : settings.captureMode === "new" ? settings.newNoteFolderPath : settings.logFolder);
   }
   const current = this.drafts.current!;
   const { day, time } = localParts(new Date());
   const settings = { ...this.getSettings() };
   const path = current.archivePath ?? archivePath(settings, current, day, time);
   const snapshot = await this.drafts.prepareArchive(path, time, settings.captureMode);
   const file = await saveEntry(this.vaultApp, snapshot);
   const cleared = await this.drafts.clearIfUnchanged(snapshot);
   if (cleared) {
    if (this.editor.value === text) this.editor.value = "";
    this.status.setText(`已保存到 ${file.path}`);
   } else {
    this.editor.value = this.drafts.current?.content ?? "";
    this.status.setText(`已保存到 ${file.path}；保留了更新的草稿`);
   }
   this.button.setText("归档");
   this.editor.focus();
  } catch (error) {
   const reason = error instanceof Error ? error.message : String(error);
   if (this.drafts.current && this.drafts.current.content !== text) this.editor.value = this.drafts.current.content;
   this.status.setText(this.drafts.current?.archivePath ? `归档未完成：${reason}。可重试，避免重复记录。` : `保存失败：${reason}`);
  } finally { this.saving = false; this.button.disabled = false; this.editor.readOnly = !!this.drafts.current?.archivePath; if (this.editor.readOnly) this.button.setText("完成归档"); }
 }
}
