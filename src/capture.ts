import { App, ItemView, Notice, WorkspaceLeaf, setIcon } from "obsidian";
import { DraftStore } from "./storage/DraftStore";
import { CaptureViewSettings, CaptureViewSettingsPatch } from "./core/types";
import { archivePath, localParts, saveEntry } from "./storage/ArchiveService";

export const CAPTURE_VIEW_TYPE = "chronote-capture";

export interface CaptureViewActions {
 updateSettings(patch: CaptureViewSettingsPatch): Promise<void>;
 startBall(): void;
}

export class CaptureView extends ItemView {
 private editor!: HTMLTextAreaElement;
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
  this.card = root.createDiv({ cls: "chronote-card" });
  const header = this.card.createDiv({ cls: "chronote-heading" });
  const headingRow = header.createDiv({ cls: "chronote-heading-row" });
  const brand = headingRow.createDiv({ cls: "chronote-brand" });
  const logo = brand.createEl("span", { cls: "chronote-brand-icon", attr: { "aria-hidden": "true" } });
  setIcon(logo, "file-text");
  brand.createEl("h2", { text: "Chronote" });
  const headingActions = headingRow.createDiv({ cls: "chronote-heading-actions" });
  this.settingsButton = headingActions.createEl("button", { cls: "chronote-icon-button chronote-settings-trigger", attr: {
   type: "button", "aria-label": "悬浮球和窗口设置", title: "更多操作和悬浮球设置", "aria-expanded": "false",
  } });
  setIcon(this.settingsButton, "settings");
  this.settingsPanel = this.card.createDiv({ cls: "chronote-settings-panel", attr: { "aria-label": "悬浮球和窗口设置面板" } });
  this.settingsPanel.hidden = true;
  this.renderQuickSettings();
  this.registerDomEvent(this.settingsButton, "click", () => this.toggleQuickSettings());
  this.registerDomEvent(this.settingsPanel, "keydown", (event: KeyboardEvent) => {
   if (event.key === "Escape") { event.stopPropagation(); this.toggleQuickSettings(false); this.settingsButton.focus(); }
  });
  this.target = header.createEl("p", { cls: "chronote-target-label" });
  this.editor = this.card.createEl("textarea", { cls: "chronote-editor", attr: { placeholder: "现在在做什么？有什么想法？", "aria-label": "记录内容" } });
  const footer = this.card.createDiv({ cls: "chronote-footer" });
  const footerInfo = footer.createDiv({ cls: "chronote-footer-info" });
  this.status = footerInfo.createEl("span", { cls: "chronote-status", text: "等待输入" });
  this.status.dataset.state = "empty";
  this.status.setAttribute("aria-live", "polite");
  this.footerTarget = footerInfo.createEl("span", { cls: "chronote-footer-target" });
  const footerActions = footer.createDiv({ cls: "chronote-footer-actions" });
  footerActions.createEl("span", { cls: "chronote-shortcut", text: "Ctrl / ⌘ + Enter" });
  this.button = footerActions.createEl("button", { text: "归档", cls: "mod-cta" });
  this.refreshTarget();
  if (this.drafts.current?.content) {
   this.editor.value = this.drafts.current.content;
   this.setStatus("saved", this.drafts.current.archivePath ? "上次归档尚未完成，请点击完成归档" : "已恢复未归档草稿");
   if (this.drafts.current.archivePath) { this.editor.readOnly = true; this.button.setText("完成归档"); }
  }
  this.drafts.onSaved = () => { if (!this.saving) this.setStatus("saved", "草稿已保存"); };
  this.drafts.onSaving = () => { if (!this.saving) this.setStatus("saving", "正在保存草稿…"); };
  this.drafts.onError = error => { this.setStatus("error", `草稿保存失败：${error instanceof Error ? error.message : String(error)}`); };
  this.registerDomEvent(this.editor, "input", () => {
   const settings = this.getSettings();
   const target = settings.captureMode === "note" ? settings.targetNote : settings.captureMode === "new" ? settings.newNoteFolderPath : settings.logFolder;
   this.drafts.edit(this.editor.value, settings.captureMode, target);
   this.setStatus("editing", "正在编辑…");
  });
  this.registerDomEvent(this.button, "click", () => { void this.save(); });
  let composing = false;
  this.registerDomEvent(this.editor, "compositionstart", () => { composing = true; });
  this.registerDomEvent(this.editor, "compositionend", () => { composing = false; });
  this.registerDomEvent(this.editor, "keydown", (event: KeyboardEvent) => {
   if (!composing && !event.isComposing && event.keyCode !== 229 && !event.repeat && (event.ctrlKey || event.metaKey) && event.key === "Enter") {
    event.preventDefault();
    event.stopPropagation();
    void this.save();
   }
  });
 }
 private renderQuickSettings() {
  const panel = this.settingsPanel;
  panel.empty();
  const settings = this.getSettings();
  const ballSection = panel.createDiv({ cls: "chronote-settings-section" });
  ballSection.createEl("h3", { text: "桌面悬浮球" });
  this.addToggle(ballSection, "随 Obsidian 启动悬浮球", settings.autoStartBall, value => this.persistSettings({ autoStartBall: value }));
  const pathLabel = ballSection.createEl("label", { cls: "chronote-setting-field" });
  pathLabel.createEl("span", { text: "悬浮球程序路径" });
  const pathRow = pathLabel.createDiv({ cls: "chronote-setting-path" });
  const pathInput = pathRow.createEl("input", { attr: {
   type: "text", "aria-label": "悬浮球程序路径", placeholder: "Chronote.exe 的完整路径",
  } });
  pathInput.value = settings.ballExecutable;
  this.registerDomEvent(pathInput, "change", () => this.persistSettings({ ballExecutable: pathInput.value.trim() }));
  const startButton = pathRow.createEl("button", { text: "启动", attr: { type: "button", "aria-label": "立即启动悬浮球" } });
  this.registerDomEvent(startButton, "click", () => this.actions.startBall());

  const windowSection = panel.createDiv({ cls: "chronote-settings-section" });
  windowSection.createEl("h3", { text: "记录窗口" });
  this.addToggle(windowSection, "窗口置顶", settings.alwaysOnTop, value => this.persistSettings({ alwaysOnTop: value }));
  this.addToggle(windowSection, "隐藏标签栏", settings.hideTabBar, value => this.persistSettings({ hideTabBar: value }));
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
   ["窗口置顶", settings.alwaysOnTop],
   ["隐藏标签栏", settings.hideTabBar],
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
  }
 }
 async onClose() {
  this.drafts.onSaved = () => {};
  this.drafts.onSaving = () => {};
  this.drafts.onError = () => {};
  try { await this.drafts.flush(); }
  catch (error) { console.error("Chronote: draft flush failed", error); new Notice("Chronote：草稿保存失败，请重新打开记录窗口重试。"); }
 }
 refreshTarget() {
  if (!this.target) return;
  const settings = this.getSettings();
  this.contentEl.dataset.windowMotion = settings.windowMotion ?? "system";
  const pending = this.drafts.current?.archivePath;
  const destination = settings.captureMode === "note" ? settings.targetNote : settings.captureMode === "new" ? settings.newNoteFolderPath : settings.logFolder;
  const mode = settings.captureMode === "daily" ? "每日日志" : settings.captureMode === "note" ? "指定笔记" : "新建笔记";
  this.target.setText(`${this.vaultApp.vault.getName()} · ${mode}`);
  this.footerTarget?.setText(pending ? `待完成 · ${pending}` : `保存至 ${destination || "/"}`);
 }
 focusEditor() { this.refreshTarget(); if (this.settingsPanel?.hidden !== false) this.editor?.focus({ preventScroll: true }); }
 setWindowTransition(state: "opening" | "closing" | null, nativeBounds = false) {
  this.card?.classList.toggle("is-opening", state === "opening");
  this.card?.classList.toggle("is-closing", state === "closing");
  this.card?.classList.toggle("has-native-motion", state !== null && nativeBounds);
 }
 closeQuickSettings() { if (this.settingsPanel) this.toggleQuickSettings(false); }
 private setStatus(state: string, text: string) { this.status.dataset.state = state; this.status.setText(text); }
 private async save() {
  if (this.saving) return;
  const text = this.editor.value;
  if (!text.trim()) { this.setStatus("empty", "先输入一些内容吧"); this.editor.focus(); return; }
  this.saving = true;
  this.button.disabled = true;
  this.editor.readOnly = true;
  this.setStatus("saving", "正在归档…");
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
   this.refreshTarget();
   const file = await saveEntry(this.vaultApp, snapshot);
   const cleared = await this.drafts.clearIfUnchanged(snapshot);
   if (cleared) {
    if (this.editor.value === text) this.editor.value = "";
   this.setStatus("archived", `已归档到 ${file.path}`);
   } else {
    this.editor.value = this.drafts.current?.content ?? "";
   this.setStatus("archived", `已归档到 ${file.path}，已保留新的草稿`);
   }
   this.button.setText("归档");
   this.refreshTarget();
   this.editor.focus();
  } catch (error) {
   const reason = error instanceof Error ? error.message : String(error);
   if (this.drafts.current && this.drafts.current.content !== text) this.editor.value = this.drafts.current.content;
   this.refreshTarget();
   this.setStatus("error", this.drafts.current?.archivePath ? `归档未完成：${reason}。可重试，避免重复记录。` : `保存失败：${reason}`);
  } finally { this.saving = false; this.button.disabled = false; this.editor.readOnly = !!this.drafts.current?.archivePath; if (this.editor.readOnly) this.button.setText("完成归档"); }
 }
}
