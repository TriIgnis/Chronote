export class TFile { path = ""; }
export class TFolder { path = ""; }
export class Plugin {}
export class PluginSettingTab {}
export class FuzzySuggestModal {}
export class Component { load() {} unload() {} }
export class MarkdownRenderer {
 static async render(_app: unknown, markdown: string, element: HTMLElement) { element.textContent = markdown; }
}
export class MarkdownView {
 mode: "source" | "preview" = "source";
 editor: { setCursor: (position: { line: number; ch: number }) => void; scrollIntoView: (range: unknown, center?: boolean) => void; focus: () => void };
 constructor(editor = { setCursor: (_position: { line: number; ch: number }) => {}, scrollIntoView: (_range: unknown, _center?: boolean) => {}, focus: () => {} }) { this.editor = editor; }
 getMode() { return this.mode; }
}
export class Scope {
 private handlers = new Map<string, (event: KeyboardEvent) => unknown>();
 constructor(private parent?: Scope) {}
 register(modifiers: string[], key: string, callback: (event: KeyboardEvent) => unknown) {
  this.handlers.set([...modifiers, key].join("+"), callback);
 }
 handle(event: KeyboardEvent) {
  const key = [event.ctrlKey && "Ctrl", event.metaKey && "Meta", event.key].filter(Boolean).join("+");
  const callback = this.handlers.get(key);
  if (callback?.(event) === false) {
   event.preventDefault();
   event.stopPropagation();
  } else this.parent?.handle(event);
 }
}
export class ItemView {
 contentEl = document.createElement("div");
 scope: Scope | null = null;
 registerDomEvent(element: HTMLElement, type: string, listener: EventListener) { element.addEventListener(type, listener); }
}
export class Notice { constructor(_message: string) {} }
export function setIcon(element: HTMLElement, name: string) { element.dataset.icon = name; }
export function normalizePath(path: string) { return path; }
