import { App, Component, ItemView, MarkdownRenderer, Notice, Scope, WorkspaceLeaf, setIcon } from "obsidian";
import type { CaptureViewSettings } from "../core/types";
import { ThemeManager } from "../theme/ThemeManager";
import { HistoryIndexer, HistoryIndexProgress } from "./HistoryIndexer";
import { HistoryRecord } from "./HistoryParser";

export const HISTORY_VIEW_TYPE = "chronote-history";
const PAGE_SIZE = 40;
const PAGE_STEP = 40;

type HistoryFilter = "all" | "today" | "week" | "month";

export interface HistoryViewActions {
	openSource(record: HistoryRecord): Promise<void>;
}

function localDateKey(date: Date): string {
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function dateFromKey(dateKey: string): Date | null {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
	if (!match) return null;
	const [, year, month, day] = match.map(Number);
	const date = new Date(year, month - 1, day);
	if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
	return date;
}

function dateLabel(dateKey: string): string {
	const date = dateFromKey(dateKey);
	if (!date) return "日期未知";
	const today = new Date();
	const todayKey = localDateKey(today);
	if (dateKey === todayKey) return "今天";
	today.setDate(today.getDate() - 1);
	if (dateKey === localDateKey(today)) return "昨天";
	return new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "long", day: "numeric", weekday: "long" }).format(date);
}

function isRecordInFilter(record: HistoryRecord, filter: HistoryFilter, now = new Date()): boolean {
	if (filter === "all") return true;
	if (!record.dateKey) return false;
	const recordDate = dateFromKey(record.dateKey);
	if (!recordDate) return false;
	const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
	if (filter === "today") return recordDate.getTime() === today.getTime();
	if (filter === "month") return recordDate.getFullYear() === today.getFullYear() && recordDate.getMonth() === today.getMonth();
	const dayFromMonday = (today.getDay() + 6) % 7;
	const monday = new Date(today);
	monday.setDate(today.getDate() - dayFromMonday);
	return recordDate >= monday && recordDate <= today;
}

function highlightText(element: HTMLElement, text: string, query: string): void {
	const terms = query.trim().split(/\s+/).filter(Boolean).sort((left, right) => right.length - left.length);
	if (terms.length === 0) {
		element.textContent = text;
		return;
	}
	const pattern = new RegExp(terms.map(term => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "giu");
	let cursor = 0;
	for (const match of text.matchAll(pattern)) {
		const index = match.index ?? 0;
		if (index > cursor) element.appendChild(document.createTextNode(text.slice(cursor, index)));
		const mark = document.createElement("mark");
		mark.textContent = match[0];
		element.appendChild(mark);
		cursor = index + match[0].length;
	}
	if (cursor < text.length) element.appendChild(document.createTextNode(text.slice(cursor)));
}

function matchingExcerpt(record: HistoryRecord, query: string): string {
	const terms = query.trim().split(/\s+/).filter(Boolean);
	const summary = record.summary.toLocaleLowerCase();
	if (terms.length === 0 || terms.every(term => summary.includes(term.toLocaleLowerCase()))) {
		return record.summary || "打开记录以阅读完整内容。";
	}
	const lowered = record.content.toLocaleLowerCase();
	const firstMatch = terms
		.map(term => lowered.indexOf(term.toLocaleLowerCase()))
		.filter(index => index >= 0)
		.sort((left, right) => left - right)[0];
	if (firstMatch === undefined) return record.summary || "打开记录以阅读完整内容。";

	const start = Math.max(0, firstMatch - 64);
	const end = Math.min(record.content.length, firstMatch + 112);
	const excerpt = record.content.slice(start, end).replace(/\s+/g, " ").trim();
	return `${start > 0 ? "…" : ""}${excerpt}${end < record.content.length ? "…" : ""}`;
}

export class HistoryView extends ItemView {
	private shell!: HTMLElement;
	private timelinePage!: HTMLElement;
	private timelineHost!: HTMLElement;
	private scrollHost!: HTMLElement;
	private detailPage!: HTMLElement;
	private status!: HTMLElement;
	private searchInput!: HTMLInputElement;
	private dateFromInput!: HTMLInputElement;
	private dateToInput!: HTMLInputElement;
	private readonly filterButtons = new Map<HistoryFilter, HTMLButtonElement>();
	private activeFilter: HistoryFilter = "all";
	private visibleLimit = PAGE_SIZE;
	private selectedIndex = -1;
	private unsubscribe: (() => void) | null = null;
	private detailComponent: Component | null = null;
	private selectedRecord: HistoryRecord | null = null;
	private progress: HistoryIndexProgress;
	private loadError: unknown = null;
	private viewOpen = false;
	private readonly onScroll = () => {
		if (this.scrollHost.scrollHeight - this.scrollHost.scrollTop - this.scrollHost.clientHeight < 180) this.showMore();
	};
	private readonly onKeyDown = (event: KeyboardEvent) => this.handleKeyDown(event);
	private readonly onTimelineClick = (event: MouseEvent) => {
		const target = event.target as Element | null;
		const button = target?.closest<HTMLButtonElement>("[data-record-id]");
		if (!button?.dataset.recordId) return;
		const record = this.indexer.getById(button.dataset.recordId);
		if (record) void this.showDetail(record);
	};
	private readonly onDetailClick = (event: MouseEvent) => {
		const target = event.target as Element | null;
		const button = target?.closest<HTMLButtonElement>("[data-history-action]");
		const record = this.selectedRecord;
		if (!button || !record) return;
		if (button.dataset.historyAction === "back") this.showTimeline();
		else if (button.dataset.historyAction === "copy") void this.copyRecord(record);
		else if (button.dataset.historyAction === "source") void this.openSource(record);
	};
	private readonly onSearch = () => {
		this.selectedIndex = -1;
		this.visibleLimit = PAGE_SIZE;
		this.renderTimeline();
	};

	constructor(
		leaf: WorkspaceLeaf,
		private readonly historyApp: App,
		private readonly indexer: HistoryIndexer,
		private readonly getTheme: () => CaptureViewSettings["theme"],
		private readonly actions: HistoryViewActions
	) {
		super(leaf);
		this.progress = indexer.getProgress();
	}

	getViewType(): string { return HISTORY_VIEW_TYPE; }
	getDisplayText(): string { return "Chronote History"; }
	getIcon(): string { return "history"; }

	refreshTheme(): void {
		ThemeManager.apply(this.contentEl, this.getTheme());
	}

	async onOpen(): Promise<void> {
		this.viewOpen = true;
		this.loadError = null;
		this.progress = this.indexer.getProgress();
		this.selectedRecord = null;
		this.filterButtons.clear();
		const root = this.contentEl;
		root.empty();
		root.addClass("chronote-history-view");
		root.ownerDocument.body.classList.add("chronote-history-popout");
		ThemeManager.apply(root, this.getTheme());
		this.shell = root.createDiv({ cls: "chronote-history-shell" });
		this.renderTimelinePage();
		this.renderDetailPage();
		root.addEventListener("keydown", this.onKeyDown);
		this.timelineHost.addEventListener("click", this.onTimelineClick);
		this.detailPage.addEventListener("click", this.onDetailClick);
		this.scrollHost.addEventListener("scroll", this.onScroll, { passive: true });
		this.searchInput.addEventListener("input", this.onSearch);
		this.renderTimeline();
		this.scope = new Scope(this.historyApp.scope);
		const focusSearch = (event: KeyboardEvent) => {
			if (!this.detailPage.hidden) this.showTimeline();
			this.searchInput.focus();
			this.searchInput.select();
			return false;
		};
		this.scope.register(["Ctrl"], "F", focusSearch);
		this.scope.register(["Meta"], "F", focusSearch);
		this.unsubscribe = this.indexer.subscribe(() => {
			this.progress = this.indexer.getProgress();
			this.renderTimeline();
		});
		void this.indexer.initialize().catch(error => {
			if (!this.viewOpen) return;
			this.loadError = error;
			this.renderTimeline();
		});
	}

	async onClose(): Promise<void> {
		this.viewOpen = false;
		this.unsubscribe?.();
		this.unsubscribe = null;
		this.scope = null;
		this.contentEl.removeEventListener("keydown", this.onKeyDown);
		this.timelineHost?.removeEventListener("click", this.onTimelineClick);
		this.detailPage?.removeEventListener("click", this.onDetailClick);
		this.scrollHost?.removeEventListener("scroll", this.onScroll);
		this.searchInput?.removeEventListener("input", this.onSearch);
		this.dateFromInput?.removeEventListener("change", this.onSearch);
		this.dateToInput?.removeEventListener("change", this.onSearch);
		this.detailComponent?.unload();
		this.detailComponent = null;
		this.contentEl.ownerDocument.body.classList.remove("chronote-history-popout");
	}

	private renderTimelinePage(): void {
		this.timelinePage = this.shell.createDiv({ cls: "chronote-history-timeline-page" });
		const header = this.timelinePage.createEl("header", { cls: "chronote-history-header" });
		const brand = header.createDiv({ cls: "chronote-history-brand" });
		const icon = brand.createEl("span", { cls: "chronote-history-icon", attr: { "aria-hidden": "true" } });
		setIcon(icon, "history");
		const copy = brand.createDiv({ cls: "chronote-history-brand-copy" });
		copy.createEl("h1", { text: "History" });
		copy.createEl("p", { text: "Find the moments you captured with Chronote." });

		const searchWrap = this.timelinePage.createDiv({ cls: "chronote-history-search-wrap" });
		const searchIcon = searchWrap.createEl("span", { cls: "chronote-history-search-icon", attr: { "aria-hidden": "true" } });
		setIcon(searchIcon, "search");
		this.searchInput = searchWrap.createEl("input", { attr: {
			type: "search", placeholder: "搜索记录、想法……", "aria-label": "搜索 Chronote 历史记录",
			autocomplete: "off", spellcheck: "false",
		} });
		const shortcut = searchWrap.createEl("span", { cls: "chronote-history-shortcut", text: "Ctrl / ⌘ F", attr: { "aria-hidden": "true" } });
		const dateRange = this.timelinePage.createDiv({ cls: "chronote-history-date-range" });
		const fromLabel = dateRange.createEl("label", { cls: "chronote-history-date-field" });
		fromLabel.createEl("span", { text: "从" });
		this.dateFromInput = fromLabel.createEl("input", { attr: { type: "date", "aria-label": "起始日期" } });
		const toLabel = dateRange.createEl("label", { cls: "chronote-history-date-field" });
		toLabel.createEl("span", { text: "至" });
		this.dateToInput = toLabel.createEl("input", { attr: { type: "date", "aria-label": "结束日期" } });
		this.dateFromInput.addEventListener("change", this.onSearch);
		this.dateToInput.addEventListener("change", this.onSearch);
		const filters = this.timelinePage.createEl("nav", { cls: "chronote-history-filters", attr: { "aria-label": "按日期筛选" } });
		for (const [filter, label] of [["all", "全部"], ["today", "今天"], ["week", "本周"], ["month", "本月"]] as Array<[HistoryFilter, string]>) {
			const button = filters.createEl("button", { cls: "chronote-history-filter", text: label, attr: {
				type: "button", "aria-pressed": String(filter === this.activeFilter),
			} });
			this.filterButtons.set(filter, button);
			button.addEventListener("click", () => {
				this.activeFilter = filter;
				this.visibleLimit = PAGE_SIZE;
				this.selectedIndex = -1;
				this.updateFilterButtons();
				this.renderTimeline();
			});
		}
		this.status = this.timelinePage.createEl("p", { cls: "chronote-history-status", attr: { role: "status", "aria-live": "polite" } });
		this.scrollHost = this.timelinePage.createDiv({ cls: "chronote-history-scroll", attr: { tabindex: "0", "aria-label": "历史记录时间线" } });
		this.timelineHost = this.scrollHost.createDiv({ cls: "chronote-history-timeline" });
		this.moreButton = this.scrollHost.createEl("button", { cls: "chronote-history-more", text: "加载更多", attr: { type: "button" } });
		this.moreButton.addEventListener("click", () => this.showMore());
	}

	private moreButton!: HTMLButtonElement;

	private renderDetailPage(): void {
		this.detailPage = this.shell.createDiv({ cls: "chronote-history-detail", attr: { hidden: "" } });
	}

	private recordsForView(): HistoryRecord[] {
		const terms = this.searchInput.value.toLocaleLowerCase().split(/\s+/).filter(Boolean);
		return this.indexer.getRecords().filter(record =>
			isRecordInFilter(record, this.activeFilter) &&
			this.isWithinDateRange(record) &&
			terms.every(term => record.searchText.includes(term))
		);
	}

	private isWithinDateRange(record: HistoryRecord): boolean {
		const from = this.dateFromInput?.value ?? "";
		const to = this.dateToInput?.value ?? "";
		if (!from && !to) return true;
		if (!record.dateKey) return false;
		return (!from || record.dateKey >= from) && (!to || record.dateKey <= to);
	}

	private renderTimeline(): void {
		if (!this.timelineHost || this.selectedRecord) return;
		const records = this.recordsForView();
		this.timelineHost.empty();
		const visibleRecords = records.slice(0, this.visibleLimit);
		this.status.setText(this.statusText(records.length, visibleRecords.length));
		this.moreButton.hidden = visibleRecords.length >= records.length;
		this.moreButton.disabled = this.progress.complete === false && this.progress.indexed === 0;

		if (visibleRecords.length === 0) {
			const empty = this.timelineHost.createDiv({ cls: "chronote-history-empty" });
			const emptyIcon = empty.createEl("span", { cls: "chronote-history-empty-icon", attr: { "aria-hidden": "true" } });
			setIcon(emptyIcon, this.loadError || this.progress.failed > 0 ? "alert-circle" : this.searchInput.value.trim() ? "search-x" : "notebook-pen");
			const message = this.loadError || this.progress.failed > 0
				? "读取历史记录时遇到问题，已保留可读取的记录。"
				: this.progress.complete
					? this.searchInput.value.trim() ? "没有找到匹配的记录。" : "这里还没有 Chronote 记录。"
					: "正在扫描 Vault 中的 Markdown 记录……";
			empty.createEl("p", { text: message });
			return;
		}

		const groups = new Map<string, HistoryRecord[]>();
		for (const record of visibleRecords) {
			const key = record.dateKey ?? "unknown";
			const group = groups.get(key) ?? [];
			group.push(record);
			groups.set(key, group);
		}
		let index = 0;
		for (const [dateKey, groupRecords] of groups) {
			const group = this.timelineHost.createEl("section", { cls: "chronote-history-day" });
			group.dataset.date = dateKey;
			group.createEl("h2", { cls: "chronote-history-day-heading", text: dateKey === "unknown" ? "日期未知" : dateLabel(dateKey) });
			const list = group.createDiv({ cls: "chronote-history-record-list" });
			for (const record of groupRecords) {
				const recordIndex = index++;
				this.renderRecord(list, record, recordIndex);
			}
		}
	}

	private renderRecord(parent: HTMLElement, record: HistoryRecord, index: number): void {
		const button = parent.createEl("button", { cls: "chronote-history-record", attr: {
			type: "button", "data-record-id": record.id, "aria-label": `${record.timeLabel ?? "时间未知"} ${record.title}`,
			"aria-current": String(index === this.selectedIndex),
		} });
		button.dataset.recordId = record.id;
		const rail = button.createDiv({ cls: "chronote-history-record-rail", attr: { "aria-hidden": "true" } });
		rail.createEl("span", { cls: "chronote-history-record-dot" });
		const body = button.createDiv({ cls: "chronote-history-record-body" });
		const meta = body.createDiv({ cls: "chronote-history-record-meta" });
		meta.createEl("time", { cls: "chronote-history-record-time", text: record.timeLabel ?? "时间未知" });
		meta.createEl("span", { cls: "chronote-history-record-file", text: record.filePath });
		const title = body.createEl("h3", { cls: "chronote-history-record-title" });
		highlightText(title, record.title, this.searchInput.value);
		const summary = body.createEl("p", { cls: "chronote-history-record-summary" });
		highlightText(summary, matchingExcerpt(record, this.searchInput.value), this.searchInput.value);
	}

	private statusText(total: number, visible: number): string {
		if (this.loadError) return "History 载入失败，请重新打开此页面。";
		if (!this.progress.complete && this.progress.total > 0) {
			return `正在索引记录…… ${this.progress.indexed} / ${this.progress.total} 个 Markdown 文件`;
		}
		if (this.progress.failed > 0) return `已载入 ${total} 条记录，${this.progress.failed} 个文件暂时无法读取。`;
		return total > visible ? `显示 ${visible} / ${total} 条记录` : `${total} 条记录`;
	}

	private updateFilterButtons(): void {
		for (const [filter, button] of this.filterButtons) button.setAttribute("aria-pressed", String(filter === this.activeFilter));
	}

	private showMore(): void {
		const total = this.recordsForView().length;
		if (this.visibleLimit >= total) return;
		this.visibleLimit += PAGE_STEP;
		this.renderTimeline();
	}

	private async showDetail(record: HistoryRecord): Promise<void> {
		this.selectedRecord = record;
		this.detailComponent?.unload();
		const component = new Component();
		component.load();
		this.detailComponent = component;
		this.timelinePage.hidden = true;
		this.detailPage.empty();
		this.detailPage.hidden = false;
		const heading = this.detailPage.createEl("header", { cls: "chronote-history-detail-header" });
		const back = heading.createEl("button", { cls: "chronote-history-icon-button", attr: {
			type: "button", "aria-label": "返回历史时间线", title: "返回时间线", "data-history-action": "back",
		} });
		setIcon(back, "arrow-left");
		back.focus();
		const headingText = heading.createDiv({ cls: "chronote-history-detail-heading" });
		headingText.createEl("h1", { text: record.title });
		headingText.createEl("p", { text: `${record.dateKey ? dateLabel(record.dateKey) : "日期未知"} · ${record.timeLabel ?? "时间未知"} · ${record.filePath}` });
		const actions = heading.createDiv({ cls: "chronote-history-detail-actions" });
		const copy = actions.createEl("button", { cls: "chronote-history-icon-button", attr: {
			type: "button", "aria-label": "复制记录内容", title: "复制内容", "data-history-action": "copy",
		} });
		setIcon(copy, "copy");
		const source = actions.createEl("button", { cls: "chronote-history-source-button", text: "在 Obsidian 中打开", attr: {
			type: "button", "aria-label": "在 Obsidian 中打开原文", "data-history-action": "source",
		} });
		const content = this.detailPage.createDiv({ cls: "chronote-history-markdown markdown-rendered" });
		if (!record.content) content.createEl("p", { cls: "chronote-history-empty-content", text: "这是一条空记录。" });
		try {
			await MarkdownRenderer.render(this.historyApp, record.content, content, record.filePath, component);
		} catch (error) {
			if (this.selectedRecord !== record) return;
			content.createEl("p", { cls: "chronote-history-render-error", text: "Markdown 无法完整渲染，以下为原始内容。" });
			content.createEl("pre").createEl("code", { text: record.content });
			console.error("Chronote History: Markdown render failed", error);
		}
	}

	private showTimeline(): void {
		this.selectedRecord = null;
		this.detailComponent?.unload();
		this.detailComponent = null;
		this.detailPage.empty();
		this.detailPage.hidden = true;
		this.timelinePage.hidden = false;
		this.searchInput.focus();
		this.renderTimeline();
	}

	private async copyRecord(record: HistoryRecord): Promise<void> {
		try {
			await navigator.clipboard.writeText(record.content);
			new Notice("已复制记录内容");
		} catch {
			new Notice("无法访问剪贴板，请手动选择并复制内容。");
		}
	}

	private async openSource(record: HistoryRecord): Promise<void> {
		try { await this.actions.openSource(record); }
		catch (error) { new Notice(`无法打开原始记录：${error instanceof Error ? error.message : String(error)}`); }
	}

	private handleKeyDown(event: KeyboardEvent): void {
		if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") {
			event.preventDefault();
			if (!this.detailPage.hidden) this.showTimeline();
			this.searchInput.focus();
			this.searchInput.select();
			return;
		}
		if (event.key === "Escape") {
			if (!this.detailPage.hidden) {
				event.preventDefault();
				this.showTimeline();
			} else if (this.searchInput.value) {
				event.preventDefault();
				this.searchInput.value = "";
				this.onSearch();
			} else if (this.dateFromInput.value || this.dateToInput.value) {
				event.preventDefault();
				this.dateFromInput.value = "";
				this.dateToInput.value = "";
				this.onSearch();
			}
			return;
		}
		if (!this.detailPage.hidden || !["ArrowDown", "ArrowUp", "Enter"].includes(event.key)) return;
		const records = this.recordsForView().slice(0, this.visibleLimit);
		if (records.length === 0) return;
		if (event.key === "Enter") {
			if (this.selectedIndex >= 0) {
				event.preventDefault();
				void this.showDetail(records[this.selectedIndex]);
			}
			return;
		}
		event.preventDefault();
		this.selectedIndex = Math.min(records.length - 1, Math.max(0, this.selectedIndex + (event.key === "ArrowDown" ? 1 : -1)));
		this.renderTimeline();
		const selected = this.timelineHost.querySelector<HTMLElement>(`[data-record-id="${records[this.selectedIndex].id}"]`);
		selected?.scrollIntoView?.({ block: "nearest" });
	}
}
