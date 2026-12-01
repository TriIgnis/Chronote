export class TFile { path = ""; }
export class TFolder { path = ""; }
export class Plugin {}
export class PluginSettingTab {}
export class FuzzySuggestModal {}
export class ItemView {
 contentEl = document.createElement("div");
 registerDomEvent(element: HTMLElement, type: string, listener: EventListener) { element.addEventListener(type, listener); }
}
export class Notice { constructor(_message: string) {} }
export function setIcon(element: HTMLElement, name: string) { element.dataset.icon = name; }
export function normalizePath(path: string) { return path; }
