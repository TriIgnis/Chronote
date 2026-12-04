import { TFile, TFolder } from "obsidian";
import type { App, EventRef } from "obsidian";
import { HistoryRecord, parseHistoryFile } from "./HistoryParser";

export interface HistoryIndexProgress {
	indexed: number;
	total: number;
	failed: number;
	complete: boolean;
}

function isMarkdownFile(file: TFile): boolean {
	return /\.md$/i.test(file.path);
}

function comparePaths(left: string, right: string): number {
	return left < right ? -1 : left > right ? 1 : 0;
}

function compareRecords(left: HistoryRecord, right: HistoryRecord): number {
	if (left.dateKey && !right.dateKey) return -1;
	if (!left.dateKey && right.dateKey) return 1;
	if (left.dateKey && right.dateKey && left.dateKey !== right.dateKey) {
		return comparePaths(right.dateKey, left.dateKey);
	}
	if (left.timestamp !== null && right.timestamp === null) return -1;
	if (left.timestamp === null && right.timestamp !== null) return 1;
	if (left.timestamp !== null && right.timestamp !== null && left.timestamp !== right.timestamp) {
		return right.timestamp - left.timestamp;
	}
	if (left.timeLabel && right.timeLabel && left.timeLabel !== right.timeLabel) {
		return comparePaths(right.timeLabel, left.timeLabel);
	}
	return comparePaths(left.filePath, right.filePath) || left.startOffset - right.startOffset;
}

/** Builds a disposable in-memory view of Chronote markers found in Vault Markdown. */
export class HistoryIndexer {
	private readonly recordsByPath = new Map<string, HistoryRecord[]>();
	private readonly recordsById = new Map<string, Map<string, HistoryRecord>>();
	private readonly listeners = new Set<() => void>();
	private readonly activeReads = new Map<string, number>();
	private readonly failures = new Set<string>();
	private eventRefs: EventRef[] = [];
	private initialization: Promise<void> | null = null;
	private disposed = false;
	private nextReadToken = 0;
	private progress: HistoryIndexProgress = { indexed: 0, total: 0, failed: 0, complete: false };

	constructor(private readonly app: App, private readonly batchSize = 64) {}

	initialize(onProgress?: (progress: HistoryIndexProgress) => void): Promise<void> {
		if (this.initialization) return this.initialization;
		if (this.disposed) return Promise.resolve();
		this.attachVaultEvents();
		this.initialization = this.scan(onProgress);
		return this.initialization;
	}

	getRecords(): HistoryRecord[] {
		return [...this.recordsById.values()]
			.map(copies => this.firstByPath(copies))
			.filter((record): record is HistoryRecord => record !== null)
			.sort(compareRecords);
	}

	getById(id: string): HistoryRecord | null {
		const copies = this.recordsById.get(id.toLowerCase());
		return copies ? this.firstByPath(copies) : null;
	}

	getByFile(filePath: string): HistoryRecord[] {
		return [...(this.recordsByPath.get(filePath) ?? [])].sort(compareRecords);
	}

	getProgress(): HistoryIndexProgress {
		return { ...this.progress };
	}

	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	async indexFile(file: TFile): Promise<void> {
		if (!isMarkdownFile(file)) {
			this.removePath(file.path);
			return;
		}
		await this.readFile(file, true);
	}

	async renameFile(file: TFile, oldPath: string): Promise<void> {
		if (oldPath !== file.path) this.removePath(oldPath, false);
		if (isMarkdownFile(file)) await this.readFile(file, true);
		else {
			this.removePath(file.path, false);
			this.publishChange();
		}
	}

	removePath(filePath: string, notify = true, recursive = false): void {
		if (!recursive) {
			this.activeReads.delete(filePath);
			this.failures.delete(filePath);
			this.removeRecords(filePath);
		} else {
			const affectedPaths = new Set([
				...this.recordsByPath.keys(),
				...this.failures,
				...this.activeReads.keys(),
			]);
			for (const path of affectedPaths) {
				if (!path.startsWith(`${filePath}/`)) continue;
				this.activeReads.delete(path);
				this.failures.delete(path);
				this.removeRecords(path);
			}
		}
		this.updateFailureCount();
		if (notify) this.publishChange();
	}

	dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		for (const ref of this.eventRefs) this.app.vault.offref(ref);
		this.eventRefs = [];
		this.activeReads.clear();
		this.listeners.clear();
	}

	private async scan(onProgress?: (progress: HistoryIndexProgress) => void): Promise<void> {
		const files = this.app.vault.getMarkdownFiles();
		this.progress = { indexed: 0, total: files.length, failed: 0, complete: false };
		onProgress?.(this.getProgress());

		const batchSize = Math.max(1, this.batchSize);
		for (let offset = 0; offset < files.length && !this.disposed; offset += batchSize) {
			const batch = files.slice(offset, offset + batchSize);
			await Promise.all(batch.map(file => this.readFile(file, false).catch(() => {})));
			if (this.disposed) return;
			const indexed = Math.min(offset + batch.length, files.length);
			this.progress = {
				indexed,
				total: files.length,
				failed: this.failures.size,
				complete: indexed === files.length,
			};
			onProgress?.(this.getProgress());
			this.publishChange();
			if (offset + batch.length < files.length) await new Promise<void>(resolve => setTimeout(resolve, 0));
		}

		if (files.length === 0) {
			this.progress = { ...this.progress, complete: true };
			onProgress?.(this.getProgress());
			this.publishChange();
		}
	}

	private attachVaultEvents(): void {
		const vault = this.app.vault;
		this.eventRefs = [
			vault.on("create", file => {
				if (file instanceof TFile && isMarkdownFile(file)) void this.indexFile(file).catch(() => {});
			}),
			vault.on("modify", file => {
				if (file instanceof TFile && isMarkdownFile(file)) void this.indexFile(file).catch(() => {});
			}),
			vault.on("delete", file => this.removePath(file.path, true, file instanceof TFolder)),
			vault.on("rename", (file, oldPath) => {
				if (file instanceof TFile) void this.renameFile(file, oldPath).catch(() => {});
				else {
					this.removePath(oldPath, false, true);
					const prefix = `${file.path}/`;
					for (const markdownFile of vault.getMarkdownFiles()) {
						if (markdownFile.path.startsWith(prefix)) void this.indexFile(markdownFile).catch(() => {});
					}
				}
			}),
		];
	}

	private async readFile(file: TFile, notify: boolean): Promise<void> {
		if (this.disposed) return;
		const path = file.path;
		const readToken = ++this.nextReadToken;
		this.activeReads.set(path, readToken);
		try {
			const markdown = await this.app.vault.cachedRead(file);
			if (this.disposed || this.activeReads.get(path) !== readToken) return;
			const records = parseHistoryFile(path, markdown);
			if (this.disposed || this.activeReads.get(path) !== readToken) return;
			this.activeReads.delete(path);
			this.failures.delete(path);
			this.replaceRecords(path, records);
		} catch (error) {
			if (this.activeReads.get(path) !== readToken) return;
			this.activeReads.delete(path);
			this.failures.add(path);
			this.updateFailureCount();
			if (notify) this.publishChange();
			throw error;
		}
		this.updateFailureCount();
		if (notify) this.publishChange();
	}

	private replaceRecords(filePath: string, records: HistoryRecord[]): void {
		this.removeRecords(filePath);
		if (records.length === 0) return;
		this.recordsByPath.set(filePath, records);
		for (const record of records) {
			const id = record.id.toLowerCase();
			const copies = this.recordsById.get(id) ?? new Map<string, HistoryRecord>();
			copies.set(filePath, record);
			this.recordsById.set(id, copies);
		}
	}

	private removeRecords(filePath: string): void {
		const records = this.recordsByPath.get(filePath);
		if (!records) return;
		this.recordsByPath.delete(filePath);
		for (const record of records) {
			const id = record.id.toLowerCase();
			const copies = this.recordsById.get(id);
			copies?.delete(filePath);
			if (copies?.size === 0) this.recordsById.delete(id);
		}
	}

	private firstByPath(copies: Map<string, HistoryRecord>): HistoryRecord | null {
		let first: HistoryRecord | null = null;
		for (const record of copies.values()) {
			if (!first || comparePaths(record.filePath, first.filePath) < 0) first = record;
		}
		return first;
	}

	private updateFailureCount(): void {
		this.progress = { ...this.progress, failed: this.failures.size };
	}

	private publishChange(): void {
		for (const listener of this.listeners) listener();
	}
}
