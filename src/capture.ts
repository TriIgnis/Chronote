import { App, ItemView, Notice, Scope, WorkspaceLeaf, setIcon } from "obsidian";
import { Compartment, EditorState } from "@codemirror/state";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { EditorView, keymap, placeholder } from "@codemirror/view";
import { DraftStore } from "./storage/DraftStore";
import { CaptureViewSettings, CaptureViewSettingsPatch } from "./core/types";
import { ThemeManager } from "./theme/ThemeManager";
import { DEFAULT_THEME, THEME_LABELS } from "./theme/DesignTokens";
import { archivePath, localParts, saveEntry } from "./storage/ArchiveService";
import { inlinePreview } from "./editor/inline-preview";
import { readOnlyExtension } from "./editor/read-only";

export const CAPTURE_VIEW_TYPE = "chronote-capture";
const AUTO_HIDE_LABEL = "归档后自动收起";

export interface CaptureViewActions {
 updateSettings(patch: CaptureViewSettingsPatch): Promise<void>;
 startBall(): void;
 openHistory?(): void;
 hidePopout?(view: CaptureView): boolean;
}

export class CaptureView extends ItemView {
 private editorView: EditorView | null = null;
 private readonly readOnlyMode = new Compartment();
 private status!: HTMLElement;
 private target!: HTMLElement;
 private footerTarget!: HTMLElement;
 private button!: HTMLButtonElement;
 private settingsButton!: HTMLButtonElement;
 private settingsPanel!: HTMLElement;
 private card!: HTMLElement;
 private saving = false;
 constructor(leaf: WorkspaceLeaf, private vaultApp: App, private getSettings: () => CaptureViewSettings, private drafts: DraftStore, private actions: CaptureViewActions = { updateSettings: async () => {}, startBall: () => {} }) { super(leaf); }
 getViewType() { return CAPTURE_VIEW_TYPE; }
 getDisplayText() { return "Chronote"; }
 getIcon() { return "pencil"; }
 async onOpen() {
  const root = this.contentEl;
  root.empty();
  root.addClass("chronote-view");
  ThemeManager.apply(root, this.getSettings().theme);
  this.card = root.createDiv({ cls: "chronote-card" });
  const header = this.card.createEl("header", { cls: "chronote-heading" });
  const brand = header.createDiv({ cls: "chronote-brand" });
  const logo = brand.createEl("span", { cls: "chronote-brand-icon", attr: { "aria-hidden": "true" } });
  setIcon(logo, "file-text");
  const headingText = brand.createDiv({ cls: "chronote-heading-text" });
  headingText.createEl("h2", { text: "Chronote" });
  this.target = headingText.createEl("p", { cls: "chronote-target-label" });
  const headingActions = header.createDiv({ cls: "chronote-heading-actions" });
  const historyButton = headingActions.createEl("button", { cls: "chronote-icon-button", attr: {
   type: "button", "aria-label": "打开 Chronote History", title: "历史记录",
  } });
  setIcon(historyButton, "history");
  this.registerDomEvent(historyButton, "click", () => this.actions.openHistory?.());
  this.settingsButton = headingActions.createEl("button", { cls: "chronote-icon-button chronote-settings-trigger", attr: {
   type: "button", "aria-label": "悬浮球和窗口设置", title: "更多操作和悬浮球设置",
   "aria-expanded": "false", "aria-controls": "chronote-quick-settings",
  } });
  setIcon(this.settingsButton, "settings");
  this.settingsPanel = this.card.createDiv({ cls: "chronote-settings-panel", attr: {
   role: "region", "aria-label": "悬浮球和窗口设置面板",
  } });
  this.settingsPanel.id = "chronote-quick-settings";
  this.settingsPanel.hidden = true;
  this.renderQuickSettings();
  this.registerDomEvent(this.settingsButton, "click", () => this.toggleQuickSettings());
  this.registerDomEvent(this.settingsPanel, "keydown", (event: KeyboardEvent) => {
   if (event.key === "Escape") { event.stopPropagation(); this.toggleQuickSettings(false); this.settingsButton.focus(); }
  });
  const editorHost = this.card.createDiv({ cls: "chronote-editor" });
  const pendingArchive = !!this.drafts.current?.archivePath;
  this.editorView = new EditorView({
   state: this.createEditorState(this.drafts.current?.content ?? "", pendingArchive),
   parent: editorHost,
   root: editorHost.ownerDocument,
  });
  const footer = this.card.createEl("footer", { cls: "chronote-footer" });
  const captureTools = footer.createDiv({ cls: "chronote-capture-tools" });
  captureTools.createEl("button", { cls: "chronote-quick-option", text: "类型", attr: {
   type: "button", "aria-label": "记录类型", title: "记录类型将在后续版本开放", disabled: "",
  } });
  captureTools.createEl("button", { cls: "chronote-quick-option", text: "空白模板", attr: {
   type: "button", "aria-label": "模板", title: "模板将在后续版本开放", disabled: "",
  } });
  const footerMain = footer.createDiv({ cls: "chronote-footer-main" });
  const footerInfo = footerMain.createDiv({ cls: "chronote-footer-info" });
  this.status = footerInfo.createEl("span", { cls: "chronote-status", text: "等待输入", attr: { role: "status" } });
  this.status.dataset.state = "empty";
  this.footerTarget = footerInfo.createEl("span", { cls: "chronote-footer-target" });
  const footerActions = footerMain.createDiv({ cls: "chronote-footer-actions" });
  footerActions.createEl("span", { cls: "chronote-shortcut", text: "Ctrl / ⌘ + Enter" });
  this.button = footerActions.createEl("button", { text: "归档", cls: "mod-cta", attr: { type: "button" } });
  this.refreshTarget();
  if (this.drafts.current?.content) {
   this.setStatus("saved", this.drafts.current.archivePath ? "上次归档尚未完成，请点击完成归档" : "已恢复未归档草稿");
   if (this.drafts.current.archivePath) this.button.setText("完成归档");
  }
  this.drafts.onSaved = () => { if (!this.saving) this.setStatus("saved", "草稿已保存"); };
  this.drafts.onSaving = () => { if (!this.saving) this.setStatus("saving", "正在保存草稿…"); };
  this.drafts.onError = error => { this.setStatus("error", `草稿保存失败：${error instanceof Error ? error.message : String(error)}`); };
  this.registerDomEvent(this.button, "click", () => { void this.save(); });
  let composing = false;
  this.registerDomEvent(editorHost, "compositionstart", () => { composing = true; });
  this.registerDomEvent(editorHost, "compositionend", () => { composing = false; });
  // Obsidian resolves its own Ctrl/Cmd+Enter binding before editor DOM listeners.
  this.scope = new Scope(this.vaultApp.scope);
  const archiveOnEnter = (event: KeyboardEvent) => {
   const editor = this.editorView;
   if (!editor || event.target !== editor.contentDOM || composing ||
       editor.compositionStarted || event.isComposing || event.keyCode === 229) return;
   if (!event.repeat) void this.save();
   return false;
  };
  this.scope.register(["Ctrl"], "Enter", archiveOnEnter);
  this.scope.register(["Meta"], "Enter", archiveOnEnter);
 }
 private createEditorState(doc: string, readOnly: boolean) {
  return EditorState.create({
   doc,
   extensions: [
    markdown({ base: markdownLanguage }),
    history(),
    keymap.of([...defaultKeymap, ...historyKeymap]),
    inlinePreview(),
    placeholder("现在在做什么？有什么想法？"),
    EditorView.lineWrapping,
    EditorView.contentAttributes.of({
     "aria-label": "记录内容",
     "aria-placeholder": "现在在做什么？有什么想法？",
    }),
    this.readOnlyMode.of(readOnlyExtension(readOnly)),
    EditorView.updateListener.of(update => {
     if (!update.docChanged || update.startState.readOnly) return;
     const settings = this.getSettings();
     const target = settings.captureMode === "note" ? settings.targetNote : settings.captureMode === "new" ? settings.newNoteFolderPath : settings.logFolder;
     this.drafts.edit(update.state.doc.toString(), settings.captureMode, target);
     this.setStatus("editing", "正在编辑…");
    }),
   ],
  });
 }
 private renderQuickSettings() {
  const panel = this.settingsPanel;
  panel.empty();
  const settings = this.getSettings();
  const ballSection = panel.createDiv({ cls: "chronote-settings-section" });
  ballSection.createEl("h3", { text: "桌面悬浮球" });
  this.addToggle(ballSection, "随 Obsidian 启动悬浮球", settings.autoStartBall, value => this.persistSettings({ autoStartBall: value }));
  this.addToggle(ballSection, "悬浮球呼吸", settings.ballBreathing ?? true, value => this.persistSettings({ ballBreathing: value }));
  this.addToggle(ballSection, "悬浮球边缘吸附", settings.ballSnapToEdge ?? false, value => this.persistSettings({ ballSnapToEdge: value }));
  const pathLabel = ballSection.createEl("label", { cls: "chronote-setting-field" });
  pathLabel.createEl("span", { text: "悬浮球程序路径" });
  const pathRow = pathLabel.createDiv({ cls: "chronote-setting-path" });
  const pathInput = pathRow.createEl("input", { attr: {
   type: "text", "aria-label": "悬浮球程序路径", placeholder: "Chronote.exe 的完整路径",
  } });
  pathInput.value = settings.ballExecutable;
  this.registerDomEvent(pathInput, "change", () => this.persistSettings({ ballExecutable: pathInput.value.trim() }));
  const startButton = pathRow.createEl("button", { text: "启动", cls: "chronote-setting-action", attr: {
   type: "button", "aria-label": "立即启动悬浮球",
  } });
  this.registerDomEvent(startButton, "click", () => this.actions.startBall());

  const windowSection = panel.createDiv({ cls: "chronote-settings-section" });
  windowSection.createEl("h3", { text: "记录窗口" });
  const themeLabel = windowSection.createEl("label", { cls: "chronote-setting-field" });
  themeLabel.createEl("span", { text: "速记主题" });
  const theme = themeLabel.createEl("select", { attr: { "aria-label": "速记主题" } });
  for (const [value, text] of Object.entries(THEME_LABELS)) {
   theme.createEl("option", { text, attr: { value } });
  }
  theme.value = ThemeManager.isTheme(settings.theme) ? settings.theme : DEFAULT_THEME;
  this.registerDomEvent(theme, "change", async () => {
   const value = theme.value;
   if (!ThemeManager.isTheme(value)) return;
   theme.disabled = true;
   try { await this.persistSettings({ theme: value }); }
   finally { theme.disabled = false; }
  });
  this.addToggle(windowSection, "窗口置顶", settings.alwaysOnTop, value => this.persistSettings({ alwaysOnTop: value }));
  this.addToggle(windowSection, "隐藏标签栏", settings.hideTabBar, value => this.persistSettings({ hideTabBar: value }));
  this.addToggle(windowSection, AUTO_HIDE_LABEL, settings.autoHideAfterArchive === true,
   value => this.persistSettings({ autoHideAfterArchive: value }));
  const motionLabel = windowSection.createEl("label", { cls: "chronote-setting-field" });
  motionLabel.createEl("span", { text: "窗口动效" });
  const motion = motionLabel.createEl("select", { attr: { "aria-label": "窗口动效" } });
  motion.createEl("option", { text: "跟随系统", attr: { value: "system" } });
  motion.createEl("option", { text: "开启", attr: { value: "on" } });
  motion.createEl("option", { text: "关闭", attr: { value: "off" } });
  motion.value = settings.windowMotion ?? "system";
  this.registerDomEvent(motion, "change", () => this.persistSettings({ windowMotion: motion.value as CaptureViewSettings["windowMotion"] }));
  const opacityLabel = windowSection.createEl("label", { cls: "chronote-setting-field" });
  opacityLabel.createEl("span", { text: "窗口不透明度" });
  const opacityRow = opacityLabel.createDiv({ cls: "chronote-setting-opacity" });
  const opacityInput = opacityRow.createEl("input", { attr: {
   type: "range", min: "0.2", max: "1", step: "0.05", "aria-label": "记录窗口不透明度",
  } });
  opacityInput.value = String(settings.opacity);
  const opacityValue = opacityRow.createEl("output", { text: `${Math.round(settings.opacity * 100)}%` });
  this.registerDomEvent(opacityInput, "input", () => { opacityValue.setText(`${Math.round(Number(opacityInput.value) * 100)}%`); });
  this.registerDomEvent(opacityInput, "change", () => this.persistSettings({ opacity: Number(opacityInput.value) }));
 }
 private addToggle(parent: HTMLElement, label: string, checked: boolean, onChange: (value: boolean) => void) {
  const row = parent.createEl("label", { cls: "chronote-setting-toggle" });
  const input = row.createEl("input", { attr: { type: "checkbox", "aria-label": label } });
  input.checked = checked;
  row.createEl("span", { text: label });
  this.registerDomEvent(input, "change", () => onChange(input.checked));
 }
 private syncQuickSettings() {
  const settings = this.getSettings();
  const values: Array<[string, boolean]> = [
   ["随 Obsidian 启动悬浮球", settings.autoStartBall],
   ["悬浮球呼吸", settings.ballBreathing ?? true],
   ["悬浮球边缘吸附", settings.ballSnapToEdge ?? false],
   ["窗口置顶", settings.alwaysOnTop],
   ["隐藏标签栏", settings.hideTabBar],
   [AUTO_HIDE_LABEL, settings.autoHideAfterArchive === true],
  ];
  for (const [label, value] of values) {
   const input = this.settingsPanel.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
   if (input) input.checked = value;
  }
  const path = this.settingsPanel.querySelector<HTMLInputElement>("input[aria-label='悬浮球程序路径']");
  if (path) path.value = settings.ballExecutable;
  const opacity = this.settingsPanel.querySelector<HTMLInputElement>("input[aria-label='记录窗口不透明度']");
  if (opacity) opacity.value = String(settings.opacity);
  const output = this.settingsPanel.querySelector<HTMLOutputElement>(".chronote-setting-opacity output");
  if (output) output.setText(`${Math.round(settings.opacity * 100)}%`);
  const motion = this.settingsPanel.querySelector<HTMLSelectElement>("select[aria-label='窗口动效']");
  if (motion) motion.value = settings.windowMotion ?? "system";
  const theme = this.settingsPanel.querySelector<HTMLSelectElement>("select[aria-label='速记主题']");
  if (theme) theme.value = ThemeManager.isTheme(settings.theme) ? settings.theme : DEFAULT_THEME;
 }
 private toggleQuickSettings(force?: boolean) {
  const open = force ?? this.settingsPanel.hidden;
  this.settingsPanel.hidden = !open;
  this.settingsButton.setAttribute("aria-expanded", String(open));
 }
 private async persistSettings(patch: CaptureViewSettingsPatch) {
  try {
   await this.actions.updateSettings(patch);
   this.refreshTarget();
  } catch (error) {
   this.setStatus("error", `设置保存失败：${error instanceof Error ? error.message : String(error)}`);
   this.syncQuickSettings();
   this.refreshTarget();
  }
 }
 async onClose() {
  this.scope = null;
  const editorView = this.editorView;
  this.editorView = null;
  editorView?.destroy();
  this.drafts.onSaved = () => {};
  this.drafts.onSaving = () => {};
  this.drafts.onError = () => {};
  try { await this.drafts.flush(); }
  catch (error) { console.error("Chronote: draft flush failed", error); new Notice("Chronote：草稿保存失败，请重新打开记录窗口重试。"); }
 }
 refreshTarget() {
  if (!this.target) return;
  const settings = this.getSettings();
  ThemeManager.apply(this.contentEl, settings.theme);
  this.contentEl.dataset.windowMotion = settings.windowMotion ?? "system";
  const pending = this.drafts.current?.archivePath;
  const destination = settings.captureMode === "note" ? settings.targetNote : settings.captureMode === "new" ? settings.newNoteFolderPath : settings.logFolder;
  const mode = settings.captureMode === "daily" ? "每日日志" : settings.captureMode === "note" ? "指定笔记" : "新建笔记";
  this.target.setText(`${this.vaultApp.vault.getName()} · ${mode}`);
  const target = pending ? `待完成 · ${pending}` : `保存至 ${destination || "/"}`;
  this.footerTarget.setText(target);
  this.footerTarget.title = target;
 }
 focusEditor() { this.refreshTarget(); if (this.settingsPanel?.hidden !== false) this.editorView?.focus(); }
 setWindowTransition(state: "opening" | "closing" | null, nativeBounds = false, duration = 300, layoutBounds?: { width: number; height: number }) {
  if (state) this.card?.style.setProperty("--chronote-window-duration", `${duration}ms`);
  if (state && nativeBounds && layoutBounds && this.card?.dataset.nativeMotion !== "true") {
   const heading = this.card?.querySelector<HTMLElement>(".chronote-heading");
   const editor = this.card?.querySelector<HTMLElement>(".chronote-editor");
   const footer = this.card?.querySelector<HTMLElement>(".chronote-footer");
   if (heading && editor && footer) {
    const headingHeight = heading.getBoundingClientRect().height;
    const footerHeight = footer.getBoundingClientRect().height;
    const currentEditorHeight = editor.getBoundingClientRect().height;
    const editorStyle = editor.ownerDocument.defaultView?.getComputedStyle(editor);
    const editorMargins = (Number.parseFloat(editorStyle?.marginTop ?? "0") || 0) +
     (Number.parseFloat(editorStyle?.marginBottom ?? "0") || 0);
    const editorHeight = Math.max(1, (currentEditorHeight || layoutBounds.height - headingHeight - footerHeight - 2) - editorMargins);
    this.card?.style.setProperty("--chronote-motion-heading-height", `${headingHeight}px`);
    this.card?.style.setProperty("--chronote-motion-editor-height", `${editorHeight}px`);
    this.card?.style.setProperty("--chronote-motion-footer-height", `${footerHeight}px`);
   }
  } else if (!state || !nativeBounds) {
   for (const property of [
    "--chronote-window-duration",
    "--chronote-motion-heading-height",
    "--chronote-motion-editor-height",
    "--chronote-motion-footer-height",
   ]) this.card?.style.removeProperty(property);
  }
  this.card?.classList.toggle("is-opening", state === "opening");
  this.card?.classList.toggle("is-closing", state === "closing");
  this.card?.classList.toggle("has-native-motion", state !== null && nativeBounds);
  if (this.card) {
   if (state !== null && nativeBounds) this.card.dataset.nativeMotion = "true";
   else delete this.card.dataset.nativeMotion;
  }
 }
 closeQuickSettings() { if (this.settingsPanel) this.toggleQuickSettings(false); }
 private setStatus(state: string, text: string) { this.status.dataset.state = state; this.status.setText(text); }
 private setReadOnly(readOnly: boolean) {
  this.editorView?.dispatch({ effects: this.readOnlyMode.reconfigure(readOnlyExtension(readOnly)) });
 }
 private setEditorContent(content: string) {
  const editor = this.editorView;
  if (!editor || editor.state.doc.toString() === content) return;
  // A different draft has its own undo history.
  editor.setState(this.createEditorState(content, editor.state.readOnly));
 }
 private async save() {
  if (this.saving) return;
  const editor = this.editorView;
  if (!editor) return;
  const text = editor.state.doc.toString();
  if (!text.trim()) { this.setStatus("empty", "先输入一些内容吧"); editor.focus(); return; }
  this.saving = true;
  this.button.disabled = true;
  this.setReadOnly(true);
  this.setStatus("saving", "正在归档…");
  let archiveComplete = false;
  try {
   if (!this.drafts.current || this.drafts.current.content !== text) {
    const settings = this.getSettings();
    this.drafts.edit(text, settings.captureMode, settings.captureMode === "note" ? settings.targetNote : settings.captureMode === "new" ? settings.newNoteFolderPath : settings.logFolder);
   }
   const current = this.drafts.current!;
   const archiveDate = new Date();
   const { day, time } = localParts(archiveDate);
   const settings = { ...this.getSettings() };
   const path = current.archivePath ?? archivePath(settings, current, day, time);
   const snapshot = await this.drafts.prepareArchive(path, time, settings.captureMode, archiveDate.toISOString());
   this.refreshTarget();
   const file = await saveEntry(this.vaultApp, snapshot);
   const cleared = await this.drafts.clearIfUnchanged(snapshot);
   if (this.editorView !== editor) return;
   if (cleared) {
    if (editor.state.doc.toString() === text) this.setEditorContent("");
    this.setStatus("archived", `已归档到 ${file.path}`);
   } else {
    this.setEditorContent(this.drafts.current?.content ?? "");
    this.setStatus("archived", `已归档到 ${file.path}，已保留新的草稿`);
   }
   this.refreshTarget();
   archiveComplete = cleared && editor.state.doc.length === 0;
  } catch (error) {
   if (this.editorView !== editor) return;
   const reason = error instanceof Error ? error.message : String(error);
   if (this.drafts.current && this.drafts.current.content !== text) this.setEditorContent(this.drafts.current.content);
   this.refreshTarget();
   this.setStatus("error", this.drafts.current?.archivePath ? `归档未完成：${reason}。可重试，避免重复记录。` : `保存失败：${reason}`);
  } finally {
   this.saving = false;
   if (this.editorView === editor) {
    this.button.disabled = false;
    this.setReadOnly(!!this.drafts.current?.archivePath);
    this.button.setText(this.drafts.current?.archivePath ? "完成归档" : "归档");
   }
  }
  if (this.editorView !== editor) return;
  if (archiveComplete && this.getSettings().autoHideAfterArchive === true && this.actions.hidePopout?.(this)) return;
  editor.focus();
 }
}
