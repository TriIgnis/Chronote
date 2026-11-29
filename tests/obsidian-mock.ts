export class TFile { path = ""; }
export class TFolder { path = ""; }
export class ItemView {
 contentEl = document.createElement("div");
 registerDomEvent(element: HTMLElement, type: string, listener: EventListener) { element.addEventListener(type, listener); }
}
export class Notice { constructor(_message: string) {} }
export function normalizePath(path: string) { return path; }
