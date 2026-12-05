// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { TFile } from "obsidian";
import { HistoryIndexer } from "../src/history/HistoryIndexer";
import { HistoryView } from "../src/history/HistoryView";

const firstId = "f4ed7bd6-93c1-4dc0-bb53-76c29c7d1e3c";
const secondId = "0a1c2e84-c205-43aa-9dd4-8a196acdb4f4";

function currentDateKey() {
 const date = new Date();
 const pad = (value: number) => String(value).padStart(2, "0");
 return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function filterButton(view: HistoryView, label: string) {
 return Array.from(view.contentEl.querySelectorAll<HTMLButtonElement>(".chronote-history-filter"))
  .find(button => button.textContent === label);
}

beforeAll(() => {
 const workspaceDefaults = document.createElement("style");
 workspaceDefaults.textContent = ".workspace-leaf-content button { height: 30px; }";
 document.head.appendChild(workspaceDefaults);
 const pluginStyles = document.createElement("style");
 pluginStyles.textContent = readFileSync(resolve(__dirname, "../styles.css"), "utf8");
 document.head.appendChild(pluginStyles);
 const proto = HTMLElement.prototype as any;
 proto.empty = function () { this.replaceChildren(); };
 proto.addClass = function (name: string) { this.classList.add(name); };
 proto.setText = function (text: string) { this.textContent = text; };
 proto.createEl = function (tag: string, options: any = {}) {
  const element = document.createElement(tag);
  if (options.text) element.textContent = options.text;
  if (options.cls) element.className = options.cls;
  if (options.attr) for (const [key, value] of Object.entries(options.attr)) element.setAttribute(key, String(value));
  this.appendChild(element);
  return element;
 };
 proto.createDiv = function (options: any = {}) { return this.createEl("div", options); };
});

function historyFixture() {
 const contents: Record<string, string> = {
  [`Chronote/Logs/${currentDateKey()}.md`]: [
   `<!-- chronote:${firstId} -->`,
   "## 10:20:30",
   "",
   "# 项目进度",
   "整理本周工作，完成 History 首版。",
   "",
   "稍后复核空间关系任务的表现。",
   "",
  ].join("\n"),
  "Inbox.md": [
   `<!-- chronote:${secondId} -->`,
   "## 15:18:32",
   "",
   "# 研究想法",
   "梳理模型的空间关系与任务表现。",
   "",
  ].join("\n"),
 };
 const files = Object.keys(contents).map(path => Object.assign(new TFile(), { path }));
 const handlers = new Map<object, { event: string; callback: (...args: any[]) => void }>();
 const vault = {
  getMarkdownFiles: () => files,
  cachedRead: async (file: TFile) => contents[file.path],
  on: (event: string, callback: (...args: any[]) => void) => {
   const ref = {};
   handlers.set(ref, { event, callback });
   return ref;
  },
  offref: (ref: object) => handlers.delete(ref),
 };
 return { app: { vault } as never, contents };
}

describe("HistoryView", () => {
 it("shows indexed records and opens a read-only detail with a source action", async () => {
  const fixture = historyFixture();
  const indexer = new HistoryIndexer(fixture.app);
  const openSource = vi.fn(async () => {});
  const view = new HistoryView({} as never, fixture.app, indexer, () => "paper", { openSource });
  document.body.appendChild(view.contentEl);
  await view.onOpen();
  await indexer.initialize();

  const record = view.contentEl.querySelector<HTMLButtonElement>(`[data-record-id='${firstId}']`);
  expect(record?.textContent).toContain("项目进度");
  expect(record?.textContent).toContain("整理本周工作");
  record?.click();
  await vi.waitFor(() => expect(view.contentEl.querySelector(".chronote-history-detail")).not.toBeNull());

  expect(view.contentEl.querySelector(".chronote-history-detail")?.textContent).toContain("项目进度");
  expect(view.contentEl.querySelector(".chronote-history-markdown")?.textContent).toContain("History 首版");
  expect(document.activeElement?.getAttribute("aria-label")).toBe("返回历史时间线");
  view.contentEl.querySelector<HTMLButtonElement>("[aria-label='在 Obsidian 中打开原文']")?.click();
  expect(openSource).toHaveBeenCalledWith(indexer.getById(firstId));
  await view.onClose();
  view.contentEl.remove();
 });

 it("lets record buttons grow beyond Obsidian's default button height", async () => {
  const fixture = historyFixture();
  const indexer = new HistoryIndexer(fixture.app);
  const view = new HistoryView({} as never, fixture.app, indexer, () => "paper", { openSource: async () => {} });
  const workspaceContent = document.createElement("div");
  workspaceContent.className = "workspace-leaf-content";
  workspaceContent.appendChild(view.contentEl);
  document.body.appendChild(workspaceContent);
  await view.onOpen();
  await indexer.initialize();

  const record = view.contentEl.querySelector<HTMLButtonElement>(".chronote-history-record")!;
  expect(getComputedStyle(record).height).toBe("auto");

  await view.onClose();
  workspaceContent.remove();
 });

 it("filters with multiple Chinese keywords and keeps legacy unknown dates out of date filters", async () => {
  const fixture = historyFixture();
  const indexer = new HistoryIndexer(fixture.app);
  const view = new HistoryView({} as never, fixture.app, indexer, () => "paper", { openSource: async () => {} });
  await view.onOpen();
  await indexer.initialize();

  expect(view.contentEl.querySelectorAll(".chronote-history-record")).toHaveLength(2);
  expect(view.contentEl.querySelector('[data-date="unknown"]')?.textContent).toContain("日期未知");
  filterButton(view, "本周")?.click();
  expect(view.contentEl.querySelectorAll(".chronote-history-record")).toHaveLength(1);

  filterButton(view, "全部")?.click();
  const search = view.contentEl.querySelector<HTMLInputElement>("[aria-label='搜索 Chronote 历史记录']")!;
  search.value = "模型 空间";
  search.dispatchEvent(new Event("input", { bubbles: true }));
  expect(view.contentEl.querySelectorAll(".chronote-history-record")).toHaveLength(1);
  expect(view.contentEl.querySelector(".chronote-history-record-title")?.textContent).toBe("研究想法");
  expect(view.contentEl.querySelector(".chronote-history-record-summary mark")?.textContent).toBe("模型");

  search.value = "不存在";
  search.dispatchEvent(new Event("input", { bubbles: true }));
  expect(view.contentEl.querySelector(".chronote-history-empty")?.textContent).toContain("没有找到匹配");
  await view.onClose();
 });

 it("shows matching body context when the match is outside the summary", async () => {
  const fixture = historyFixture();
  const indexer = new HistoryIndexer(fixture.app);
  const view = new HistoryView({} as never, fixture.app, indexer, () => "paper", { openSource: async () => {} });
  await view.onOpen();
  await indexer.initialize();

  const search = view.contentEl.querySelector<HTMLInputElement>("[aria-label='搜索 Chronote 历史记录']")!;
  search.value = "空间关系";
  search.dispatchEvent(new Event("input", { bubbles: true }));

  const excerpt = view.contentEl.querySelector(".chronote-history-record-summary")?.textContent;
  expect(excerpt).toContain("稍后复核空间关系任务的表现。");
  expect(view.contentEl.querySelector(".chronote-history-record-summary mark")?.textContent).toBe("空间关系");
  await view.onClose();
 });

 it("shows body context when different search terms match the summary and body", async () => {
  const fixture = historyFixture();
  const indexer = new HistoryIndexer(fixture.app);
  const view = new HistoryView({} as never, fixture.app, indexer, () => "paper", { openSource: async () => {} });
  await view.onOpen();
  await indexer.initialize();

  const search = view.contentEl.querySelector<HTMLInputElement>("[aria-label='搜索 Chronote 历史记录']")!;
  search.value = "项目 复核";
  search.dispatchEvent(new Event("input", { bubbles: true }));

  const excerpt = view.contentEl.querySelector(".chronote-history-record-summary")?.textContent;
  expect(view.contentEl.querySelectorAll(".chronote-history-record")).toHaveLength(1);
  expect(excerpt).toContain("复核空间关系任务的表现。");
  await view.onClose();
 });

 it("filters by a custom date range while preserving unknown dates in the unfiltered timeline", async () => {
  const fixture = historyFixture();
  const indexer = new HistoryIndexer(fixture.app);
  const view = new HistoryView({} as never, fixture.app, indexer, () => "paper", { openSource: async () => {} });
  await view.onOpen();
  await indexer.initialize();

  const start = view.contentEl.querySelector<HTMLInputElement>("[aria-label='起始日期']")!;
  const end = view.contentEl.querySelector<HTMLInputElement>("[aria-label='结束日期']")!;
  start.value = currentDateKey();
  start.dispatchEvent(new Event("change", { bubbles: true }));
  end.value = currentDateKey();
  end.dispatchEvent(new Event("change", { bubbles: true }));

  expect(view.contentEl.querySelectorAll(".chronote-history-record")).toHaveLength(1);
  expect(view.contentEl.querySelector("[data-date='unknown']")).toBeNull();
  await view.onClose();
 });

 it("loads timeline records in pages of forty", async () => {
  const fixture = historyFixture();
  for (let index = 0; index < 44; index++) {
   const id = `${String(index).padStart(8, "0")}-93c1-4dc0-bb53-76c29c7d1e3c`;
   fixture.contents[`Notes/${index}.md`] = `<!-- chronote:${id} -->\n## 09:00:00\n\nRecord ${index}\n`;
  }
  const files = Object.keys(fixture.contents).map(path => Object.assign(new TFile(), { path }));
  (fixture.app as any).vault.getMarkdownFiles = () => files;
  (fixture.app as any).vault.cachedRead = async (file: TFile) => fixture.contents[file.path];
  const indexer = new HistoryIndexer(fixture.app);
  const view = new HistoryView({} as never, fixture.app, indexer, () => "paper", { openSource: async () => {} });
  await view.onOpen();
  await indexer.initialize();

  expect(view.contentEl.querySelectorAll(".chronote-history-record")).toHaveLength(40);
  view.contentEl.querySelector<HTMLButtonElement>(".chronote-history-more")?.click();
  expect(view.contentEl.querySelectorAll(".chronote-history-record")).toHaveLength(46);
  await view.onClose();
 });

 it("applies the latest Capture theme while History remains open", async () => {
  const fixture = historyFixture();
  const indexer = new HistoryIndexer(fixture.app);
  let theme: "paper" | "midnight" = "paper";
  const view = new HistoryView({} as never, fixture.app, indexer, () => theme, { openSource: async () => {} });
  await view.onOpen();

  expect(view.contentEl.dataset.theme).toBe("paper");
  theme = "midnight";
  view.refreshTheme();

  expect(view.contentEl.dataset.theme).toBe("midnight");
  expect(view.contentEl.style.getPropertyValue("--chronote-paper")).toBe("#211C19");
  await view.onClose();
 });

 it("shows a true empty state after an empty Vault scan completes", async () => {
  const file = Object.assign(new TFile(), { path: "Inbox.md" });
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  const app = { vault: {
   getMarkdownFiles: () => [file],
   cachedRead: async () => { await waiting; return ""; },
   on: () => ({}),
   offref: () => {},
  } } as never;
  const indexer = new HistoryIndexer(app);
  const view = new HistoryView({} as never, app, indexer, () => "paper", { openSource: async () => {} });
  await view.onOpen();

  expect(view.contentEl.querySelector(".chronote-history-empty")?.textContent).toContain("正在扫描");
  const initializing = indexer.initialize();
  release();
  await initializing;
  expect(view.contentEl.querySelector(".chronote-history-empty")?.textContent).toContain("这里还没有 Chronote 记录");
  expect(view.contentEl.querySelector(".chronote-history-status")?.textContent).toBe("0 条记录");
  await view.onClose();
 });

 it("supports search focus, result selection, Enter and Escape", async () => {
  const fixture = historyFixture();
  const indexer = new HistoryIndexer(fixture.app);
  const view = new HistoryView({} as never, fixture.app, indexer, () => "paper", { openSource: async () => {} });
  await view.onOpen();
  await indexer.initialize();
  const search = view.contentEl.querySelector<HTMLInputElement>("[aria-label='搜索 Chronote 历史记录']")!;
  const focusSearch = vi.spyOn(search, "focus");

  search.dispatchEvent(new KeyboardEvent("keydown", { key: "f", ctrlKey: true, bubbles: true, cancelable: true }));
  expect(focusSearch).toHaveBeenCalledOnce();
  search.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
  expect(view.contentEl.querySelector(".chronote-history-record[aria-current='true']")).not.toBeNull();
  search.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  await vi.waitFor(() => expect(view.contentEl.querySelector(".chronote-history-detail")?.hidden).toBe(false));
  view.contentEl.querySelector<HTMLButtonElement>("[aria-label='返回历史时间线']")?.dispatchEvent(
   new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
  );
  expect(view.contentEl.querySelector(".chronote-history-detail")?.hidden).toBe(true);
  await view.onClose();
 });
});
