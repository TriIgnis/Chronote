import { App, ItemView, TFile, TFolder, WorkspaceLeaf, normalizePath } from "obsidian";

export const CAPTURE_VIEW_TYPE = "chronote-capture";
export interface CaptureSettings {
 captureMode: "daily" | "note" | "new";
 logFolder: string;
 targetNote: string;
 newNoteFolderPath: string;
}

function safePath(value: string, allowEmpty: boolean): string {
 const path = value.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
 if ((!path && !allowEmpty) || path.split("/").some(part => part === "." || part === ".." || /[\x00-\x1f:*?"<>|]/.test(part))) {
  throw new Error("路径无效，请输入仓库内的相对路径。");
 }
 return path ? normalizePath(path) : "";
}

async function ensureFolder(app: App, path: string): Promise<void> {
 let current = "";
 for (const part of path.split("/").filter(Boolean)) {
  current = current ? `${current}/${part}` : part;
  const existing = app.vault.getAbstractFileByPath(current);
  if (existing && !(existing instanceof TFolder)) throw new Error(`路径不是文件夹：${current}`);
  if (!existing) {
   try { await app.vault.createFolder(current); }
   catch (error) { if (!(app.vault.getAbstractFileByPath(current) instanceof TFolder)) throw error; }
  }
 }
}

function localParts(date: Date) {
 const pad = (n: number) => String(n).padStart(2, "0");
 return { day: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
  time: `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` };
}

async function saveEntry(app: App, settings: CaptureSettings, content: string): Promise<TFile> {
 const { day, time } = localParts(new Date());
 const entry = `## ${time}\n\n${content.trim()}\n`;
 let path: string;
 if (settings.captureMode === "note") {
  path = safePath(settings.targetNote, false);
  if (!path.toLowerCase().endsWith(".md")) path += ".md";
 } else {
  const folder = safePath(settings.captureMode === "daily" ? settings.logFolder : settings.newNoteFolderPath, true);
  if (settings.captureMode === "daily") path = folder ? `${folder}/${day}.md` : `${day}.md`;
  else {
   const stem = `${day} ${time.replace(/:/g, "-")}`;
   let suffix = 0;
   do { const name = `${stem}${suffix ? `-${suffix}` : ""}.md`; path = folder ? `${folder}/${name}` : name; suffix++; }
   while (app.vault.getAbstractFileByPath(path));
  }
 }
 const slash = path.lastIndexOf("/");
 if (slash >= 0) await ensureFolder(app, path.slice(0, slash));
 let file = app.vault.getAbstractFileByPath(path);
 if (file && !(file instanceof TFile)) throw new Error(`目标路径不是笔记：${path}`);
 if (!file) {
  try { return await app.vault.create(path, entry); }
  catch (error) {
   // A different window may have created the daily or target note concurrently.
   if (settings.captureMode === "new") throw error;
   file = app.vault.getAbstractFileByPath(path);
   if (!(file instanceof TFile)) throw error;
  }
 }
 if (!(file instanceof TFile)) throw new Error(`无法打开笔记：${path}`);
 await app.vault.process(file, current => `${current}${current ? (current.endsWith("\n") ? "\n" : "\n\n") : ""}${entry}`);
 return file;
}

export class CaptureView extends ItemView {
 private editor!: HTMLTextAreaElement;
 private status!: HTMLElement;
 private button!: HTMLButtonElement;
 private saving = false;
 constructor(leaf: WorkspaceLeaf, private vaultApp: App, private getSettings: () => CaptureSettings) { super(leaf); }
 getViewType() { return CAPTURE_VIEW_TYPE; }
 getDisplayText() { return "Chronote"; }
 getIcon() { return "pencil"; }
 async onOpen() {
  const root = this.contentEl;
  root.empty();
  root.addClass("chronote-view");
  const header = root.createDiv({ cls: "chronote-heading" });
  header.createEl("h2", { text: "记录此刻" });
  header.createEl("p", { text: "工作流、想法，随手记下来。" });
  this.editor = root.createEl("textarea", { cls: "chronote-editor", attr: { placeholder: "现在在做什么？有什么想法？", "aria-label": "记录内容" } });
  const footer = root.createDiv({ cls: "chronote-footer" });
  this.status = footer.createEl("span", { cls: "chronote-status", text: "Ctrl / ⌘ + Enter 保存" });
  this.status.setAttribute("aria-live", "polite");
  this.button = footer.createEl("button", { text: "保存记录", cls: "mod-cta" });
  this.registerDomEvent(this.button, "click", () => { void this.save(); });
  this.registerDomEvent(this.editor, "keydown", (event: KeyboardEvent) => {
   if ((event.ctrlKey || event.metaKey) && event.key === "Enter") { event.preventDefault(); void this.save(); }
  });
  this.editor.focus();
 }
 private async save() {
  if (this.saving) return;
  const text = this.editor.value;
  if (!text.trim()) { this.status.setText("先输入一些内容吧"); this.editor.focus(); return; }
  this.saving = true;
  this.button.disabled = true;
  this.status.setText("正在保存…");
  try {
   const file = await saveEntry(this.vaultApp, { ...this.getSettings() }, text);
   if (this.editor.value === text) this.editor.value = "";
   this.status.setText(`已保存到 ${file.path}`);
   this.editor.focus();
  } catch (error) {
   this.status.setText(`保存失败：${error instanceof Error ? error.message : String(error)}`);
  } finally { this.saving = false; this.button.disabled = false; }
 }
}
