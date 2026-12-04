import { CAPTURE_VIEW_TYPE, CaptureView } from "./src/capture";
import { CaptureSettings, CaptureState, CaptureTrigger, CaptureViewSettings, CaptureViewSettingsPatch, ScreenBounds } from "./src/core/types";
import { migratePluginData, PluginDataStore } from "./src/storage/PluginDataStore";
import { DraftRecord, DraftStore } from "./src/storage/DraftStore";
import { CaptureStateStream, createToggleHandler } from "./src/ipc/LocalServer";
import { vaultIdentity } from "./src/ipc/VaultIdentity";
import { clampBounds, interpolateBounds, preferredCaptureBounds, windowBoundsAroundAnchor, WorkArea } from "./src/window/WindowBounds";
import { ThemeManager } from "./src/theme/ThemeManager";
import { DEFAULT_THEME } from "./src/theme/DesignTokens";
import { HistoryIndexer } from "./src/history/HistoryIndexer";
import { HISTORY_VIEW_TYPE, HistoryView } from "./src/history/HistoryView";
import { parseHistoryFile, type HistoryRecord } from "./src/history/HistoryParser";
import {
	App,
	FuzzySuggestModal,
	FileSystemAdapter,
	MarkdownView,
	TFile,
	Notice,
	Plugin,
	PluginSettingTab,
	Setting,
	WorkspaceLeaf,
	View,
	setIcon,
	WorkspaceWindow,
	normalizePath,
} from "obsidian";
import * as http from "http";
import { execFile, spawn } from "child_process";
import { setTimeout as scheduleTimeout, clearTimeout as cancelTimeout } from "node:timers";

type CaptureMode = "active" | "fixed" | "new" | "daily" | "view";

type WindowBounds = ScreenBounds;

interface ElectronScreen {
	getDisplayNearestPoint(point: { x: number; y: number }): { workArea: WorkArea };
}

const LEFT_PANEL_VIEW = "file-explorer";
const RIGHT_PANEL_VIEW = "backlink";

interface FloatingNotesSettings extends CaptureViewSettings {
	ballExecutable: string;
	autoStartBall: boolean;
	ballBreathing: boolean;
	ballSnapToEdge: boolean;
	mode: CaptureMode;
	fixedNotePath: string;
	newNoteFolder: string;
	captureView: string;
	reapplyOnShow: boolean;
	alwaysOnTop: boolean;
	visibleOnAllSpaces: boolean;
	port: number;
	bounds: WindowBounds | null;
	opacity: number;
	hideTabBar: boolean;
	autoHideAfterArchive?: boolean;
	windowMotion?: "system" | "on" | "off";
	showSidePanel: boolean;
	disableBackgroundThrottling: boolean;
	leftPanelOpen: boolean;
	rightPanelOpen: boolean;
	leftPanelWidth: number;
	rightPanelWidth: number;
	leftPanelView: string;
	rightPanelView: string;
}

const DEFAULT_SETTINGS: FloatingNotesSettings = {
 theme: DEFAULT_THEME,
	ballExecutable: "",
	autoStartBall: true,
	ballBreathing: true,
	ballSnapToEdge: false,
	mode: "view",
	fixedNotePath: "Inbox.md",
	newNoteFolder: "Inbox",
	captureView: CAPTURE_VIEW_TYPE,
	reapplyOnShow: false,
	alwaysOnTop: true,
	visibleOnAllSpaces: true,
	port: 51235,
	captureMode: "daily",
	logFolder: "Chronote/Logs",
	targetNote: "Inbox.md",
	newNoteFolderPath: "Chronote/Notes",
	bounds: null,
	opacity: 1,
	hideTabBar: false,
	autoHideAfterArchive: false,
	windowMotion: "system",
	showSidePanel: false,
	disableBackgroundThrottling: false,
	leftPanelOpen: true,
	rightPanelOpen: true,
	leftPanelWidth: 18,
	rightPanelWidth: 18,
	leftPanelView: LEFT_PANEL_VIEW,
	rightPanelView: RIGHT_PANEL_VIEW,
};

const MIN_OPACITY = 0.2;
const MAX_OPACITY = 1;
const HIDE_TAB_BAR_CLASS = "floating-notes-no-tabs";
// Popout windows have no left/right dock (Workspace owns one of each, bound to
// the main window), so the docks here are plain leaf splits inside the popout,
// collapsed and expanded by detaching / recreating the leaf.
const DOCKS_CLASS = "floating-notes-docks";
const TOGGLE_CLASS = "floating-notes-dock-toggle";
const FIRST_HEADER_CLASS = "floating-notes-first-header";
const FIRST_BAR_CLASS = "floating-notes-first-bar";
const LAST_HEADER_CLASS = "floating-notes-last-header";
// Views that own a file (or nothing) make no sense as a panel, and picking one
// would confuse the note leaf for a panel.
const NON_PANEL_VIEWS = new Set([
	"markdown",
	"empty",
	"canvas",
	"pdf",
	"image",
	"audio",
	"video",
	"unsupported",
	"release-notes",
]);
/** Obsidian appends modals, suggestion popups, and menus directly to body. */
const OVERLAY_SELECTOR = ".modal-container, .suggestion-container, .menu";
const OPEN_OVERLAY_SELECTOR = "body > .modal-container, body > .suggestion-container, body > .menu";
const MIN_PANEL_PERCENT = 8;
const MAX_PANEL_PERCENT = 50;
const WINDOW_MOTION_MS = 300;

type DockSide = "left" | "right";

/**
 * Splits size their children with `flex-grow` via the internal setDimension,
 * which lives on the item that is the direct child of the split (the tabs
 * container), not on the leaf. Values are shared out of 100.
 */
interface SizableItem {
	containerEl?: HTMLElement;
	setDimension?(percent: number | null): void;
}

const DOCKS: Record<DockSide, { icon: string; label: string }> = {
	left: { icon: "panel-left", label: "Toggle left panel" },
	right: { icon: "panel-right", label: "Toggle right panel" },
};

interface ElectronBrowserWindow {
	isDestroyed(): boolean;
	setSkipTaskbar(skip: boolean): void;
	setAlwaysOnTop(flag: boolean, level?: string): void;
	setVisibleOnAllWorkspaces(
		visible: boolean,
		options?: { visibleOnFullScreen?: boolean; skipTransformProcessType?: boolean }
	): void;
	setOpacity(opacity: number): void;
	setIgnoreMouseEvents(ignore: boolean): void;
	focus(): void;
	blur(): void;
	isFocused(): boolean;
	setFocusable(focusable: boolean): void;
	getBounds(): WindowBounds;
	setBounds(bounds: Partial<WindowBounds>): void;
	setSize(width: number, height: number): void;
	getMinimumSize?(): number[];
	setMinimumSize?(width: number, height: number): void;
	hide(): void;
	show(): void;
	showInactive(): void;
	isVisible(): boolean;
	webContents?: { setBackgroundThrottling?(allowed: boolean): void };
	on(event: "resize" | "move" | "focus" | "blur", listener: () => void): void;
	off(event: "resize" | "move" | "focus" | "blur", listener: () => void): void;
}

function readWindowBounds(bw: ElectronBrowserWindow): WindowBounds {
	// Obsidian's Electron remote can return getters tied to the popout renderer.
	const { x, y, width, height } = bw.getBounds();
	return { x, y, width, height };
}

const OBSIDIAN_BUNDLE_ID = "md.obsidian";

/** Bundle id of the frontmost macOS app, or null elsewhere / on failure. */
function frontmostAppBundleId(): Promise<string | null> {
	if (process.platform !== "darwin") return Promise.resolve(null);
	return new Promise((resolve) => {
		execFile("lsappinfo", ["front"], (err, asn) => {
			if (err || !asn.trim()) return resolve(null);
			execFile("lsappinfo", ["info", "-only", "bundleid", asn.trim()], (err2, out) => {
				const m = err2 ? null : out.match(/"CFBundleIdentifier"="([^"]+)"/);
				resolve(m ? m[1] : null);
			});
		});
	});
}

function activateApp(bundleId: string) {
	execFile("open", ["-b", bundleId], () => {});
}

interface PopoutWindow extends Window {
	electronWindow?: ElectronBrowserWindow;
}

export default class FloatingNotesPlugin extends Plugin {
	settings: FloatingNotesSettings;
	private dataStore: PluginDataStore;
	private draftStore: DraftStore;
	private historyIndexer: HistoryIndexer | null = null;
	private historyOpening: Promise<void> | null = null;
	private captureWindow: WorkspaceWindow | null = null;
	/** The leaf holding the captured note or view. Panels split off this one. */
	private contentLeaf: WorkspaceLeaf | null = null;
	private popoutBW: ElectronBrowserWindow | null = null;
	private focusReleaseTimer: number | null = null;
	/** App that was in front before the popout took focus, to return to on hide. */
	private previousApp: string | null = null;
	private popoutHidden = false;
	private pendingOpen = false;
	private pendingOpenTrigger: CaptureTrigger | null = null;
	private server: http.Server | null = null;
	private boundPort: number | null = null;
	private boundsSaveTimer: number | null = null;
	private boundsListener: (() => void) | null = null;
	private trySetupTimer: number | null = null;
	private serverRetryTimer: number | null = null;
	private pendingOpenTimer: number | null = null;
	private queuedToggle = false;
	private queuedTrigger: CaptureTrigger | null = null;
	private ballAnchor: ScreenBounds | null = null;
	private ballWorkArea: WorkArea | null = null;
	private popoutMotion: "opening" | "closing" | null = null;
	private readonly captureStates = new CaptureStateStream(() => this.captureState());
	private reopenAfterClose: { trigger?: CaptureTrigger } | null = null;
	private motionFrame: number | null = null;
	private motionWindow: Pick<Window, "requestAnimationFrame" | "cancelAnimationFrame"> | null = null;
	private motionToken = 0;
	private motionResolve: (() => void) | null = null;
	private steadyBounds: ScreenBounds | null = null;
	private restoreMinimumSize: (() => void) | null = null;
	private popoutDomCleanup: (() => void) | null = null;
	private blurHideTimer: NodeJS.Timeout | null = null;
	private unloaded = false;
	private ballStarted = false;

	async onload() {
		await this.loadSettings();
		this.registerView(CAPTURE_VIEW_TYPE, (leaf) => new CaptureView(leaf, this.app, () => this.settings, this.draftStore, {
			updateSettings: patch => this.updateCaptureViewSettings(patch),
			startBall: () => this.startBall(),
			openHistory: () => this.requestOpenHistory(),
			hidePopout: view => {
				if (this.unloaded || this.captureView() !== view) return false;
				this.hidePopout();
				return true;
			},
		}));
		this.registerView(HISTORY_VIEW_TYPE, leaf => new HistoryView(leaf, this.app, this.getHistoryIndexer(), () => this.settings.theme, {
			openSource: record => this.openHistorySource(record),
		}));
		this.addRibbonIcon("pencil", "打开 Chronote", () => { void this.toggleCapture(); });

		this.addCommand({
			id: "toggle-popout",
			name: "打开或隐藏悬浮记录",
			callback: () => {
				void this.toggleCapture();
			},
		});

		this.addCommand({
			id: "open-history",
			name: "打开 Chronote History",
			callback: () => this.requestOpenHistory(),
		});

		this.registerObsidianProtocolHandler("chronote", () => {
			void this.toggleCapture();
		});

		this.startServer();
		this.applyBackgroundThrottling();
		const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
		const syncMotionPreference = () => this.captureStates.publish();
		motionPreference.addEventListener("change", syncMotionPreference);
		this.register(() => motionPreference.removeEventListener("change", syncMotionPreference));

		this.registerEvent(
			this.app.workspace.on("window-open", (win: WorkspaceWindow) => {
				if (!this.pendingOpen) return;
				const trigger = this.pendingOpenTrigger;
				this.clearPendingOpen();
				this.adoptPopout(win, { restoreBounds: true, focus: true, trigger });
			})
		);

		this.registerEvent(
			this.app.workspace.on("window-close", (win: WorkspaceWindow) => {
				if (this.captureWindow === win) {
					this.resetState();
				}
			})
		);

		this.registerEvent(
			this.app.workspace.on("resize", () => {
				if (this.captureWindow) this.savePanelWidths();
			})
		);

		this.registerEvent(
			this.app.workspace.on("layout-change", () => {
				if (this.captureWindow) this.renderDockToggles();
			})
		);

		this.addSettingTab(new FloatingNotesSettingTab(this.app, this));

		// Obsidian restores popout windows from the saved layout on startup, before
		// plugins load. Adopt that window instead of opening a second one.
		this.app.workspace.onLayoutReady(() => {
			if (this.unloaded) return;
			if (!this.captureWindow) {
				const restored = this.findExistingPopout();
				if (restored) {
					this.adoptPopout(restored, { restoreBounds: false, focus: false });
				}
			}
			if (this.queuedToggle) {
				this.queuedToggle = false;
				const trigger = this.queuedTrigger;
				this.queuedTrigger = null;
				this.requestCapture(trigger ?? undefined);
			}
		});
	}

	private findExistingPopout(): WorkspaceWindow | null {
		let found: WorkspaceWindow | null = null;
		this.app.workspace.iterateAllLeaves((leaf) => {
			if (found) return;
			const container = leaf.getContainer();
			if (container instanceof WorkspaceWindow && leaf.view.getViewType() === CAPTURE_VIEW_TYPE) {
				found = container;
			}
		});
		return found;
	}

	private shouldReduceMotion() {
		if (this.settings.windowMotion === "off") return true;
		if (this.settings.windowMotion === "on") return false;
		return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
	}

	private usesWayland() {
		return process.platform === "linux" &&
			(process.env.XDG_SESSION_TYPE === "wayland" || !!process.env.WAYLAND_DISPLAY);
	}

	private workAreaFor(bounds: ScreenBounds): WorkArea {
		const center = { x: Math.round(bounds.x + bounds.width / 2), y: Math.round(bounds.y + bounds.height / 2) };
		try {
			const electron = require("electron");
			const electronScreen = (electron.screen ?? electron.remote?.screen) as ElectronScreen;
			return electronScreen.getDisplayNearestPoint(center).workArea;
		} catch {
			if (this.ballWorkArea && bounds === this.ballAnchor) return this.ballWorkArea;
			const screen = window.screen as Screen & { availLeft?: number; availTop?: number };
			return { x: screen.availLeft ?? 0, y: screen.availTop ?? 0, width: screen.availWidth, height: screen.availHeight };
		}
	}

	private captureView() {
		const view = this.hostLeaf()?.view;
		return view instanceof CaptureView ? view : null;
	}

	private getHistoryIndexer(): HistoryIndexer {
		if (!this.historyIndexer) this.historyIndexer = new HistoryIndexer(this.app);
		return this.historyIndexer;
	}

	private requestOpenHistory() {
		void this.openHistory().catch(error => {
			console.error("Chronote: failed to open History", error);
			new Notice("Chronote：无法打开 History，请查看开发者控制台。");
		});
	}

	private openHistory(): Promise<void> {
		if (this.historyOpening) return this.historyOpening;
		this.historyOpening = this.openHistoryLeaf().finally(() => { this.historyOpening = null; });
		return this.historyOpening;
	}

	private async openHistoryLeaf(): Promise<void> {
		const existing = this.app.workspace.getLeavesOfType(HISTORY_VIEW_TYPE)[0];
		if (existing) {
			await this.app.workspace.revealLeaf(existing);
			return;
		}
		const leaf = this.app.workspace.openPopoutLeaf({ size: { width: 680, height: 560 } });
		await leaf.setViewState({ type: HISTORY_VIEW_TYPE, active: true });
		await this.app.workspace.revealLeaf(leaf);
	}

	private async openHistorySource(record: HistoryRecord): Promise<void> {
		const checkedPaths = new Set<string>();
		const confirmInFile = async (candidate: TFile): Promise<{ file: TFile; record: HistoryRecord } | null> => {
			if (checkedPaths.has(candidate.path)) return null;
			checkedPaths.add(candidate.path);
			try {
				const markdown = await this.app.vault.cachedRead(candidate);
				const match = parseHistoryFile(candidate.path, markdown)
					.find(entry => entry.id.toLowerCase() === record.id.toLowerCase());
				return match ? { file: candidate, record: match } : null;
			} catch {
				return null;
			}
		};

		let confirmed: { file: TFile; record: HistoryRecord } | null = null;
		const original = this.app.vault.getAbstractFileByPath(record.filePath);
		if (original instanceof TFile) confirmed = await confirmInFile(original);

		if (!confirmed) {
			const indexed = this.historyIndexer?.getById(record.id);
			if (indexed && indexed.filePath !== record.filePath) {
				const indexedFile = this.app.vault.getAbstractFileByPath(indexed.filePath);
				if (indexedFile instanceof TFile) confirmed = await confirmInFile(indexedFile);
			}
		}

		if (!confirmed) {
			for (const candidate of this.app.vault.getMarkdownFiles()) {
				confirmed = await confirmInFile(candidate);
				if (confirmed) break;
			}
		}

		if (!confirmed) throw new Error("记录已移动或不存在，请刷新 History 后重试。");
		const { file } = confirmed;
		const line = confirmed.record.startLine;
		const leaf = this.app.workspace.getLeaf("tab");
		await leaf.openFile(file);
		if (leaf.view instanceof MarkdownView && leaf.view.getMode() !== "source") {
			await leaf.setViewState({ type: "markdown", active: true, state: { file: file.path, mode: "source" } });
		}
		await this.app.workspace.revealLeaf(leaf);
		if (!(leaf.view instanceof MarkdownView)) throw new Error("Obsidian 没有提供可定位的 Markdown 编辑器。");
		const position = { line, ch: 0 };
		leaf.view.editor.setCursor(position);
		leaf.view.editor.scrollIntoView({ from: position, to: position }, true);
		leaf.view.editor.focus();
	}

	private requestCapture(trigger?: CaptureTrigger) {
		void this.toggleCapture(trigger).catch(error => {
			console.error("Chronote: failed to toggle capture window", error);
			new Notice("Chronote：无法打开记录窗口，请查看开发者控制台。");
		});
	}

	private captureState(): CaptureState {
		let visible = false;
		try { visible = this.isPopoutAlive() && !!this.popoutBW?.isVisible(); }
		catch { /* The native window may have closed during the query. */ }
		return {
			phase: this.popoutMotion ?? (visible && !this.popoutHidden ? "open" : "closed"),
			duration: this.shouldReduceMotion() ? 0 : WINDOW_MOTION_MS,
			breathing: this.settings.ballBreathing !== false,
			snapToEdge: this.settings.ballSnapToEdge === true,
		};
	}

	private rememberAnchor(trigger: CaptureTrigger) {
		if (!trigger.anchor) return;
		this.ballAnchor = trigger.anchor;
		this.ballWorkArea = trigger.workArea ?? null;
	}

	private boundsMatch(actual: ScreenBounds, expected: ScreenBounds, tolerance = 8) {
		return Math.abs(actual.x - expected.x) <= tolerance && Math.abs(actual.y - expected.y) <= tolerance &&
			Math.abs(actual.width - expected.width) <= tolerance && Math.abs(actual.height - expected.height) <= tolerance;
	}

	private cancelPopoutMotion() {
		this.motionToken++;
		if (this.motionFrame !== null) {
			try { (this.motionWindow ?? window).cancelAnimationFrame(this.motionFrame); }
			catch { window.cancelAnimationFrame(this.motionFrame); }
			this.motionFrame = null;
		}
		this.motionWindow = null;
		const resolve = this.motionResolve;
		this.motionResolve = null;
		this.popoutMotion = null;
		this.captureView()?.setWindowTransition(null);
		this.restoreMinimumSize?.();
		this.restoreMinimumSize = null;
		resolve?.();
	}

	private animatePopout(bw: ElectronBrowserWindow, from: ScreenBounds, to: ScreenBounds, moveBounds: boolean, layoutBounds: ScreenBounds) {
		const opening = this.popoutMotion === "opening";
		const duration = this.shouldReduceMotion() ? 0 : WINDOW_MOTION_MS;
		if (duration === 0) return Promise.resolve();
		const popoutWindow = this.captureWindow?.win;
		const frameWindow = popoutWindow && typeof popoutWindow.requestAnimationFrame === "function" ? popoutWindow : window;
		const requestFrame = frameWindow.requestAnimationFrame.bind(frameWindow);
		this.motionWindow = frameWindow;
		this.captureView()?.setWindowTransition(opening ? "opening" : "closing", moveBounds, duration, layoutBounds);
		let startTime: number | null = null;
		let lastBounds = from;
		return new Promise<void>(resolve => {
			this.motionResolve = resolve;
			const frame = (timestamp: number) => {
				if (startTime === null) startTime = timestamp;
				const elapsed = timestamp - startTime;
				const progress = elapsed >= duration ? 1 : Math.max(0, elapsed / duration);
				const eased = opening ? 1 - (1 - progress) ** 3 : progress ** 3;
				try {
					if (!this.isPopoutAlive()) return done();
					if (progress > 0 && moveBounds) {
						const next = interpolateBounds(from, to, eased);
						if (next.x !== lastBounds.x || next.y !== lastBounds.y ||
							next.width !== lastBounds.width || next.height !== lastBounds.height) {
							bw.setBounds(next);
							lastBounds = next;
						}
					}
				} catch {
					return done();
				}
				if (progress === 1) done();
				else this.motionFrame = requestFrame(frame);
			};
			const done = () => {
				this.motionFrame = null;
				this.motionResolve = null;
				resolve();
			};
			this.motionFrame = frameWindow.requestAnimationFrame(frame);
		});
	}

	private allowBallSize(bw: ElectronBrowserWindow) {
		const minimum = bw.getMinimumSize?.();
		if (!minimum || !bw.setMinimumSize) return;
		bw.setMinimumSize(1, 1);
		this.restoreMinimumSize = () => {
			if (this.isPopoutAlive()) bw.setMinimumSize?.(minimum[0], minimum[1]);
		};
	}

	private async showPopoutFrom(anchor: ScreenBounds | null) {
		const bw = this.popoutBW;
		if (!bw || bw.isDestroyed()) return;
		const saved = preferredCaptureBounds(readWindowBounds(bw), this.settings.bounds ?? this.steadyBounds);
		const target = anchor ? windowBoundsAroundAnchor(anchor, saved, this.workAreaFor(anchor))
			: clampBounds(saved, this.workAreaFor(saved));
		this.steadyBounds = target;
		const token = ++this.motionToken;
		this.popoutMotion = "opening";
		this.clearFocusReleaseTimer();
		const reduce = this.shouldReduceMotion();
		try {
			bw.setOpacity(this.clampedOpacity());
			bw.setIgnoreMouseEvents(true);
			bw.setFocusable(true);
			let moveBounds = false;
			const wayland = this.usesWayland();
			if (anchor && !reduce && !wayland) {
				this.allowBallSize(bw);
				this.captureView()?.setWindowTransition("opening", true, WINDOW_MOTION_MS, target);
				bw.setBounds(anchor);
				moveBounds = this.boundsMatch(readWindowBounds(bw), anchor);
			}
			if (!moveBounds) {
				if (wayland) bw.setSize(target.width, target.height);
				else bw.setBounds(target);
				bw.setOpacity(this.clampedOpacity());
			}
			const motion = this.animatePopout(bw, readWindowBounds(bw), target, moveBounds, target);
			if (!bw.isVisible()) bw.showInactive();
			this.captureStates.publish();
			await motion;
			if (token === this.motionToken && this.isPopoutAlive()) {
				const actual = readWindowBounds(bw);
				this.steadyBounds = this.boundsMatch(actual, target, 3) ? target : actual;
				bw.setOpacity(this.clampedOpacity());
				bw.setIgnoreMouseEvents(false);
				bw.setSkipTaskbar(false);
				bw.focus();
				this.captureView()?.focusEditor();
			}
		} catch (error) {
			if (token === this.motionToken && this.isPopoutAlive() && bw.isVisible()) {
				bw.setOpacity(this.clampedOpacity());
				bw.setIgnoreMouseEvents(false);
				bw.setSkipTaskbar(false);
			}
			throw error;
		} finally {
			if (token === this.motionToken) {
				this.cancelPopoutMotion();
				try { this.popoutHidden = !this.isPopoutAlive() || !bw.isVisible(); }
				catch { this.popoutHidden = true; }
				this.captureStates.publish();
			}
		}
	}

	private adoptPopout(win: WorkspaceWindow, opts: { restoreBounds: boolean; focus: boolean; trigger?: CaptureTrigger | null }) {
		this.captureWindow = win;
		if (this.trySetupTimer !== null) {
			window.clearTimeout(this.trySetupTimer);
			this.trySetupTimer = null;
		}

		const trySetup = () => {
			this.trySetupTimer = null;
			if (this.unloaded || this.captureWindow !== win || win.win.closed) return;
			const bw = (win.win as PopoutWindow).electronWindow;
			if (!bw) {
				this.trySetupTimer = window.setTimeout(trySetup, 200);
				return;
			}
			try {
				this.popoutBW = bw;
				this.popoutHidden = false;
				if (opts.trigger) this.rememberAnchor(opts.trigger);
				bw.setSkipTaskbar(true);

				if (this.settings.alwaysOnTop) {
					bw.setAlwaysOnTop(true, "floating");
				}

				if (this.settings.visibleOnAllSpaces) {
					bw.setVisibleOnAllWorkspaces(true, {
						visibleOnFullScreen: true,
						skipTransformProcessType: true,
					});
				}

				if (opts.restoreBounds && process.platform !== "linux") bw.setOpacity(0);

				this.applyTabBarSetting();
				this.applyBackgroundThrottling();
				void this.applySidePanelSetting();

				this.attachBoundsListener(bw);

				this.installPopoutEvents(win.win, bw);
				this.markContentViewAsNavigation();
				if (opts.focus) this.revealPopout(opts.trigger?.anchor ?? null);
				else {
					this.steadyBounds = readWindowBounds(bw);
					bw.setOpacity(this.clampedOpacity());
				this.captureStates.publish();
				}

			} catch (error) {
				console.error("Chronote: failed to set up capture window", error);
			}
		};
		trySetup();
	}

	onunload() {
		this.unloaded = true;
		this.historyIndexer?.dispose();
		this.historyIndexer = null;
		void this.draftStore?.flush().catch(() => new Notice("Chronote：草稿保存失败，请检查存储空间。"));
		this.applyBackgroundThrottling(true);
		const bw = this.popoutBW;
		if (bw && this.isPopoutAlive()) {
			this.detachBoundsListener();
			if (this.steadyBounds) bw.setBounds(this.steadyBounds);
			bw.setFocusable(true);
			bw.setIgnoreMouseEvents(false);
			bw.setSkipTaskbar(false);
			bw.setOpacity(1);
			if (!bw.isVisible()) bw.showInactive();
		}
		this.resetState();
		this.stopServer();
	}

	async loadSettings() {
		let saved: Partial<FloatingNotesSettings> & { draft?: DraftRecord | null };
		try {
			saved = migratePluginData(await this.loadData()) as Partial<FloatingNotesSettings> & { draft?: DraftRecord | null };
		} catch (error) {
			new Notice(error instanceof Error ? error.message : "Chronote 数据加载失败");
			throw error;
		}
		const { draft, ...settings } = saved ?? {};
		this.settings = Object.assign({}, DEFAULT_SETTINGS, settings);
		if (!ThemeManager.isTheme(this.settings.theme)) this.settings.theme = DEFAULT_SETTINGS.theme;
		this.dataStore = new PluginDataStore({ ...settings, schemaVersion: 1, draft: draft ?? null }, data => this.saveData(data));
		this.draftStore = new DraftStore(draft?.schemaVersion === 1 ? draft : null, value => this.dataStore.update({ draft: value }));
	}

	async saveSettings() {
		await this.dataStore.update({ ...this.settings, schemaVersion: 1 });
		for (const leaf of this.app.workspace.getLeavesOfType(CAPTURE_VIEW_TYPE)) {
			if (leaf.view instanceof CaptureView) leaf.view.refreshTarget();
		}
		for (const leaf of this.app.workspace.getLeavesOfType(HISTORY_VIEW_TYPE)) {
			if (leaf.view instanceof HistoryView) leaf.view.refreshTheme();
		}
	}

	private async updateCaptureViewSettings(patch: CaptureViewSettingsPatch) {
		const previous: CaptureViewSettingsPatch = {};
		for (const key of Object.keys(patch) as Array<keyof CaptureViewSettingsPatch>) {
			Object.assign(previous, { [key]: this.settings[key] });
		}
		Object.assign(this.settings, patch);
		try {
			await this.saveSettings();
		} catch (error) {
			Object.assign(this.settings, previous);
			if ("alwaysOnTop" in patch) this.applyAlwaysOnTop();
			if ("hideTabBar" in patch) this.applyTabBarSetting();
			if ("opacity" in patch) this.applyOpacity();
			throw error;
		}
		if ("alwaysOnTop" in patch) this.applyAlwaysOnTop();
		if ("hideTabBar" in patch) this.applyTabBarSetting();
		if ("opacity" in patch) this.applyOpacity();
		if ("ballBreathing" in patch || "ballSnapToEdge" in patch || "windowMotion" in patch) this.captureStates.publish();
	}

	private clampedOpacity(): number {
		const v = this.settings.opacity;
		if (!Number.isFinite(v)) return MAX_OPACITY;
		return Math.min(MAX_OPACITY, Math.max(MIN_OPACITY, v));
	}

	applyTabBarSetting() {
		const body = this.captureWindow?.win?.document.body;
		if (!body) return;
		body.classList.toggle(HIDE_TAB_BAR_CLASS, this.settings.hideTabBar);
		this.renderDockToggles();
	}

	private popoutLeaves(): WorkspaceLeaf[] {
		const win = this.captureWindow;
		const leaves: WorkspaceLeaf[] = [];
		if (!win) return leaves;
		this.app.workspace.iterateAllLeaves((leaf) => {
			if (leaf.getContainer() === win) leaves.push(leaf);
		});
		return leaves;
	}

	/** All view types currently registered, keyed by type. Excludes file-holding views. */
	registeredViewTypes(): string[] {
		const registry = (this.app as unknown as { viewRegistry?: { viewByType?: Record<string, unknown> } })
			.viewRegistry?.viewByType;
		return Object.keys(registry ?? {}).filter((t) => !NON_PANEL_VIEWS.has(t));
	}

	isViewRegistered(type: string): boolean {
		return this.registeredViewTypes().includes(type);
	}

	panelView(side: DockSide): string {
		const type = side === "left" ? this.settings.leftPanelView : this.settings.rightPanelView;
		return type || (side === "left" ? LEFT_PANEL_VIEW : RIGHT_PANEL_VIEW);
	}

	/** True when the leaf sits in the same tab group as the content leaf. */
	private sharesTabGroup(leaf: WorkspaceLeaf, host: WorkspaceLeaf | null): boolean {
		return !!host && !!leaf.parent && leaf.parent === host.parent;
	}

	private panelLeaf(side: DockSide): WorkspaceLeaf | null {
		const host = this.hostLeaf();
		const matches = this.popoutLeaves().filter(
			(l) => l !== host && !this.sharesTabGroup(l, host) && l.view.getViewType() === this.panelView(side)
		);
		if (matches.length === 0) return null;
		if (this.panelView("left") !== this.panelView("right")) return matches[0];
		// Both sides run the same view: tell them apart by position.
		const sorted = matches.sort(
			(a, b) => a.view.containerEl.getBoundingClientRect().left - b.view.containerEl.getBoundingClientRect().left
		);
		return side === "left" ? sorted[0] : sorted[sorted.length - 1];
	}

	private hostLeaf(): WorkspaceLeaf | null {
		const leaves = this.popoutLeaves();
		if (this.contentLeaf && leaves.includes(this.contentLeaf)) return this.contentLeaf;

		// No remembered leaf (popout restored from a saved layout): infer it.
		const panelViews = [this.panelView("left"), this.panelView("right")];
		const guess =
			leaves.find((l) => NON_PANEL_VIEWS.has(l.view.getViewType())) ??
			leaves.find((l) => !panelViews.includes(l.view.getViewType())) ??
			this.hostLeafByPosition(leaves) ??
			null;
		if (guess) this.contentLeaf = guess;
		return guess;
	}

	/**
	 * When the capture view is also a panel view, every leaf shares a type.
	 * The content leaf is then the one not sitting at a panel's edge.
	 */
	private hostLeafByPosition(leaves: WorkspaceLeaf[]): WorkspaceLeaf | null {
		if (this.settings.mode !== "view") return null;
		const candidates = leaves
			.filter((l) => l.view.getViewType() === this.settings.captureView)
			.sort((a, b) => a.view.containerEl.getBoundingClientRect().left - b.view.containerEl.getBoundingClientRect().left);
		if (candidates.length === 0) return null;
		if (candidates.length === 1) return candidates[0];
		if (this.panelView("left") === this.settings.captureView) candidates.shift();
		if (this.panelView("right") === this.settings.captureView) candidates.pop();
		return candidates[0] ?? null;
	}

	private isOpen(side: DockSide): boolean {
		return side === "left" ? this.settings.leftPanelOpen : this.settings.rightPanelOpen;
	}

	private panelWidth(side: DockSide): number {
		const v = side === "left" ? this.settings.leftPanelWidth : this.settings.rightPanelWidth;
		if (!Number.isFinite(v)) return DEFAULT_SETTINGS.leftPanelWidth;
		return Math.min(MAX_PANEL_PERCENT, Math.max(MIN_PANEL_PERCENT, v));
	}

	/** Panels are recreated on expand, so their dragged width has to be stored. */
	private savePanelWidths() {
		if (this.popoutMotion) return;
		const doc = this.captureWindow?.win?.document;
		if (!doc) return;
		const root = doc.querySelector<HTMLElement>(".workspace-split.mod-root");
		if (!root || !root.offsetWidth) return;
		let changed = false;
		for (const side of ["left", "right"] as DockSide[]) {
			const leaf = this.panelLeaf(side);
			const el = (leaf?.parent as unknown as SizableItem | undefined)?.containerEl ?? null;
			if (!el || !el.offsetWidth) continue;
			const pct = Math.round((el.offsetWidth / root.offsetWidth) * 1000) / 10;
			if (pct < MIN_PANEL_PERCENT || pct > MAX_PANEL_PERCENT) continue;
			if (side === "left") {
				if (this.settings.leftPanelWidth === pct) continue;
				this.settings.leftPanelWidth = pct;
			} else {
				if (this.settings.rightPanelWidth === pct) continue;
				this.settings.rightPanelWidth = pct;
			}
			changed = true;
		}
		if (changed) void this.saveSettings();
	}

	private setOpen(side: DockSide, open: boolean) {
		if (side === "left") this.settings.leftPanelOpen = open;
		else this.settings.rightPanelOpen = open;
	}

	/** Reconciles both docks and the toggle buttons with the current settings. */
	async applySidePanelSetting() {
		const doc = this.captureWindow?.win?.document;
		if (!doc) return;
		doc.body.classList.toggle(DOCKS_CLASS, this.settings.showSidePanel);

		// Drop panels left behind by a changed view setting. Panels live in
		// their own split next to the content tab group; tabs the user opened
		// share the content leaf's tab group and must be left alone.
		const host = this.hostLeaf();
		const wantedViews = [this.panelView("left"), this.panelView("right")];
		for (const leaf of this.popoutLeaves()) {
			if (leaf === host || this.sharesTabGroup(leaf, host)) continue;
			if (!this.settings.showSidePanel || !wantedViews.includes(leaf.view.getViewType())) leaf.detach();
		}

		for (const side of ["left", "right"] as DockSide[]) {
			const existing = this.panelLeaf(side);
			const wanted = this.settings.showSidePanel && this.isOpen(side);
			if (wanted && !existing) await this.openPanel(side);
			else if (!wanted && existing) {
				this.savePanelWidths();
				existing.detach();
			}
		}

		// Detaching hands the freed space to the sibling split, so resize the
		// remaining columns back to the note leaf.
		this.applyPanelWidths();
		this.renderDockToggles();
	}

	async toggleDock(side: DockSide) {
		this.setOpen(side, !this.isOpen(side));
		await this.saveSettings();
		await this.applySidePanelSetting();
	}

	private async openPanel(side: DockSide) {
		const host = this.hostLeaf();
		if (!host) return;
		const leaf = this.app.workspace.createLeafBySplit(host, "vertical", side === "left");
		await leaf.setViewState({ type: this.panelView(side) });
		this.applyPanelWidths();
		this.app.workspace.setActiveLeaf(host, { focus: true });
	}

	private applyPanelWidths() {
		const host = this.hostLeaf();
		if (!host) return;
		const hostTabs = host.parent as unknown as SizableItem | undefined;
		const split = (host.parent as unknown as { parent?: { children?: SizableItem[] } })?.parent;
		const children = split?.children;
		if (!children || !hostTabs) return;

		const tabsFor = (side: DockSide) => this.panelLeaf(side)?.parent as unknown as SizableItem | undefined;
		const left = tabsFor("left");
		const right = tabsFor("right");
		const leftPct = left ? this.panelWidth("left") : 0;
		const rightPct = right ? this.panelWidth("right") : 0;
		const hostPct = Math.max(MIN_PANEL_PERCENT, 100 - leftPct - rightPct);

		for (const child of children) {
			const pct = child === left ? leftPct : child === right ? rightPct : hostPct;
			try {
				child.setDimension?.(pct);
			} catch {
				/* ignore */
			}
		}
	}

	/**
	 * The toggles mount in the tab header container of the outermost columns.
	 * With "Hide tab bar" on that container is emptied down to a thin drag
	 * strip (see styles.css) rather than removed, so the mount point is the
	 * same in both states.
	 */
	private renderDockToggles() {
		const doc = this.captureWindow?.win?.document;
		if (!doc) return;
		this.removeDockToggles();
		this.markFirstHeader();
		const leaves = this.popoutLeaves();
		doc.body.classList.toggle("chronote-card-only", !this.settings.showSidePanel &&
			leaves.length === 1 && leaves[0].view.getViewType() === CAPTURE_VIEW_TYPE);
		if (!this.settings.showSidePanel) return;

		for (const side of ["left", "right"] as DockSide[]) {
			const leaf = this.panelLeaf(side) ?? this.hostLeaf();
			if (!leaf) continue;
			const bar = leaf.view.containerEl
				.closest(".workspace-tabs")
				?.querySelector(".workspace-tab-header-container");
			if (!bar) continue;

			// Plain DOM here: the element belongs to the popout document.
			const btn = doc.createElement("button");
			btn.className = `${TOGGLE_CLASS} clickable-icon mod-${side}`;
			btn.setAttribute("aria-label", DOCKS[side].label);
			btn.classList.toggle("is-collapsed", !this.isOpen(side));
			setIcon(btn, DOCKS[side].icon);
			this.registerDomEvent(btn, "click", () => {
				void this.toggleDock(side);
			});

			if (side === "left") {
				bar.classList.add(FIRST_BAR_CLASS);
				bar.prepend(btn);
			}
			else bar.appendChild(btn);
		}
	}

	/**
	 * With the tab bar hidden the view header becomes the top row, so the
	 * leftmost column has to clear the macOS traffic lights and the rightmost
	 * one the Windows/Linux window controls.
	 */
	private markFirstHeader() {
		const doc = this.captureWindow?.win?.document;
		if (!doc) return;
		for (const cls of [FIRST_HEADER_CLASS, LAST_HEADER_CLASS]) {
			doc.querySelectorAll(`.${cls}`).forEach((el) => el.classList.remove(cls));
		}
		// With panels on, the drag strip sits above the headers instead.
		if (this.settings.showSidePanel) return;
		const header = (side: DockSide) => {
			const leaf = (this.isOpen(side) ? this.panelLeaf(side) : null) ?? this.hostLeaf();
			return leaf?.view.containerEl.querySelector(".view-header");
		};
		header("left")?.classList.add(FIRST_HEADER_CLASS);
		header("right")?.classList.add(LAST_HEADER_CLASS);
	}

	private removeDockToggles() {
		const doc = this.captureWindow?.win?.document;
		if (!doc) return;
		doc.querySelectorAll(`.${TOGGLE_CLASS}`).forEach((el) => el.remove());
		doc.querySelectorAll(`.${FIRST_BAR_CLASS}`).forEach((el) => el.classList.remove(FIRST_BAR_CLASS));
	}

	/**
	 * Electron throttles timers and rendering in a minimized window. Plugin
	 * code runs in the main window, so anything it renders into the popout
	 * (Tasks queries, Dataview blocks) stalls while the main window is down.
	 */
	applyBackgroundThrottling(forceAllowed = false) {
		const allowed = forceAllowed || !this.settings.disableBackgroundThrottling;
		const mainBW = (window as PopoutWindow).electronWindow;
		for (const bw of [mainBW, this.popoutBW]) {
			if (!bw) continue;
			try {
				if (bw.isDestroyed()) continue;
				bw.webContents?.setBackgroundThrottling?.(allowed);
			} catch {
				/* ignore */
			}
		}
	}

	applyAlwaysOnTop() {
		if (this.popoutBW && !this.popoutBW.isDestroyed()) this.popoutBW.setAlwaysOnTop(this.settings.alwaysOnTop, "floating");
	}

	applyOpacity() {
		if (!this.popoutBW || this.popoutBW.isDestroyed()) return;
		if (this.popoutHidden || this.popoutMotion) return;
		this.popoutBW.setOpacity(this.clampedOpacity());
	}

	private startServer() {
		this.stopServer();
		const serverPort = this.settings.port;

		this.server = http.createServer(createToggleHandler(() => serverPort, () => this.getVaultId(),
			trigger => this.requestCapture(trigger), trigger => this.rememberAnchor(trigger), this.captureStates));
		const server = this.server;

		server.keepAliveTimeout = 0;

		server.listen(serverPort, "127.0.0.1", () => {
			if (this.server !== server) return;
			this.boundPort = serverPort;
			if (!this.ballStarted && this.settings.autoStartBall && this.settings.ballExecutable.trim()) {
				this.ballStarted = true;
				this.startBall();
			}
		});

		server.on("error", (e: NodeJS.ErrnoException) => {
			if (this.server !== server) return;
			if (e.code === "EADDRINUSE") {
				this.settings.port++;
				void this.saveSettings();
				new Notice(`Chronote: 端口已占用，已切换至 ${this.settings.port}`);
				this.startServer();
		this.applyBackgroundThrottling();
			} else {
				this.serverRetryTimer = window.setTimeout(() => {
					this.serverRetryTimer = null;
					this.startServer();
		this.applyBackgroundThrottling();
				}, 1000);
			}
		});

		server.on("close", () => {
			if (this.server === server) {
				this.server = null;
				this.boundPort = null;
				this.serverRetryTimer = window.setTimeout(() => {
					this.serverRetryTimer = null;
					this.startServer();
		this.applyBackgroundThrottling();
				}, 1000);
			}
		});
	}

	private stopServer() {
		this.boundPort = null;
		this.captureStates.close();
		if (this.serverRetryTimer !== null) {
			window.clearTimeout(this.serverRetryTimer);
			this.serverRetryTimer = null;
		}
		if (this.server) {
			const s = this.server;
			this.server = null;
			s.close();
		}
	}

	private getVaultId(): string | null {
		const adapter = this.app.vault.adapter;
		return adapter instanceof FileSystemAdapter ? vaultIdentity(adapter.getBasePath(), process.platform) : null;
	}

	startBall() {
		const executable = this.settings.ballExecutable.trim();
		if (!executable) {
			new Notice("Chronote：请打开记录弹窗中的设置，填写悬浮球程序路径。");
			return;
		}
		if (this.boundPort === null) {
			new Notice("Chronote：本机触发服务尚未就绪，无法启动悬浮球。");
			return;
		}
		const vaultId = this.getVaultId();
		if (!vaultId) {
			new Notice("Chronote：无法识别当前仓库的位置，未启动悬浮球。");
			return;
		}
		const child = spawn(executable, [], {
			detached: true,
			stdio: "ignore",
			windowsHide: true,
			env: { ...process.env, CHRONOTE_PORT: String(this.boundPort), CHRONOTE_VAULT_ID: vaultId,
				CHRONOTE_VAULT_NAME: this.app.vault.getName(), ELECTRON_RUN_AS_NODE: undefined },
		});
		child.on("error", (error) => {
			this.ballStarted = false;
			new Notice(`Chronote：无法启动悬浮球，请检查程序路径：${error.message}`);
		});
		child.unref();
	}

	/**
	 * Obsidian re-dispatches every popout key event on the main window, where
	 * a Workspace keydown listener reacts to Escape when the active view is
	 * not a navigation view (Outline, Journal View, any plugin view) by
	 * jumping to the most recently active navigation leaf in any window.
	 * From the popout that focuses and raises the main window. That listener
	 * is registered before any plugin loads and runs before anything we can
	 * attach, but it returns early when the view reports navigation = true,
	 * so the popout's content view is marked as such.
	 */
	private markContentViewAsNavigation() {
		const view = this.hostLeaf()?.view as (View & { navigation: boolean }) | undefined;
		if (view && !view.navigation) view.navigation = true;
	}

	private overlayObserver: MutationObserver | null = null;

	/**
	 * Escape hides the popout, unless the same keypress was consumed by an
	 * overlay. Obsidian's keymap runs first and removes a closed modal from
	 * the DOM synchronously, so a plain DOM check would miss it; the observer's
	 * pending records and the event's composed path both still show it.
	 */
	private maybeHideOnEscape(e: KeyboardEvent, doc: Document) {
		if (this.popoutHidden || e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
		const isOverlay = (node: EventTarget | Node) =>
			(node as Node).nodeType === Node.ELEMENT_NODE && (node as Element).matches(OVERLAY_SELECTOR);
		const fromOverlay = e.composedPath().some(isOverlay);
		const justRemoved = (this.overlayObserver?.takeRecords() ?? []).some((r) =>
			Array.from(r.removedNodes).some(isOverlay)
		);
		if (fromOverlay || justRemoved || doc.querySelector(OPEN_OVERLAY_SELECTOR)) return;
		this.hidePopout();
	}

	private clearBlurHide() {
		if (this.blurHideTimer === null) return;
		cancelTimeout(this.blurHideTimer);
		this.blurHideTimer = null;
	}

	private installPopoutEvents(win: Window, bw: ElectronBrowserWindow) {
		const doc = win.document;
		const g = win as Window & typeof globalThis;
		this.popoutDomCleanup?.();
		doc.body.classList.add("chronote-capture-popout");
		const observer = new g.MutationObserver(() => {});
		observer.observe(doc.body, { childList: true });
		this.overlayObserver = observer;
		const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") this.maybeHideOnEscape(e, doc); };
		const onMouseUp = () => this.savePanelWidths();
		const onFocus = () => this.clearBlurHide();
		const onBlur = () => {
			this.clearBlurHide();
			if (this.popoutHidden || this.popoutMotion) return;
			// The same click may also send a toggle from the ball or ribbon.
			this.blurHideTimer = scheduleTimeout(() => {
				this.blurHideTimer = null;
				if (this.isPopoutAlive() && !bw.isFocused()) this.hidePopout();
			}, 150);
		};
		doc.addEventListener("keydown", onKey);
		doc.addEventListener("mouseup", onMouseUp);
		bw.on("focus", onFocus);
		bw.on("blur", onBlur);
		this.popoutDomCleanup = () => {
			this.clearBlurHide();
			if (this.isPopoutAlive()) {
				bw.off("focus", onFocus);
				bw.off("blur", onBlur);
			}
			observer.disconnect();
			this.overlayObserver = null;
			doc.removeEventListener("keydown", onKey);
			doc.removeEventListener("mouseup", onMouseUp);
			doc.body.classList.remove("chronote-capture-popout", "chronote-card-only");
		};
	}

	/**
	 * Closes modals, menus, and suggestion popups open inside the popout.
	 * Hiding only drops opacity, so anything left open would stay attached to
	 * an invisible window and block the same UI in every other window (#3).
	 */
	private dismissPopoutOverlays() {
		const doc = this.captureWindow?.win?.document;
		if (!doc) return;
		// Modals close on backdrop click. SuggestModal (command palette, quick
		// switcher) has a backdrop but no close button, so prefer the backdrop.
		for (const container of Array.from(doc.querySelectorAll<HTMLElement>("body > .modal-container"))) {
			const target =
				container.querySelector<HTMLElement>(".modal-bg") ??
				container.querySelector<HTMLElement>(".modal-close-button");
			target?.click();
		}
		if (doc.querySelector("body > .menu, body > .suggestion-container")) {
			doc.body.dispatchEvent(
				new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true })
			);
		}
	}

	private hidePopout(anchor = this.ballAnchor) {
		const bw = this.popoutBW;
		if (!bw || bw.isDestroyed() || this.popoutHidden || this.popoutMotion) return;
		this.clearBlurHide();
		void this.draftStore.flush().catch(() => new Notice("Chronote：草稿保存失败，请重新打开记录窗口重试。"));
		this.captureView()?.closeQuickSettings();
		this.dismissPopoutOverlays();
		const from = readWindowBounds(bw);
		this.rememberBounds(this.steadyBounds && this.boundsMatch(this.steadyBounds, from, 3) ? this.steadyBounds : from);
		this.popoutMotion = "closing";
		const token = ++this.motionToken;
		const moveBounds = !!anchor && !this.usesWayland() && !this.shouldReduceMotion();
		this.captureStates.publish();
		void (async () => {
			try {
				if (moveBounds) this.allowBallSize(bw);
				bw.setIgnoreMouseEvents(true);
				await this.animatePopout(bw, from, anchor ?? from, moveBounds, from);
				if (token !== this.motionToken || !this.isPopoutAlive()) return;
				this.finishHidePopout(bw);
				// Keep the full-size rectangle while hidden for Obsidian's workspace.
				if (moveBounds) bw.setBounds(from);
			} catch (error) {
				if (token === this.motionToken && this.isPopoutAlive() && !this.popoutHidden) {
					bw.setOpacity(this.clampedOpacity());
					bw.setIgnoreMouseEvents(false);
				}
				throw error;
			} finally {
				if (token === this.motionToken) {
					const reopen = this.reopenAfterClose;
					this.reopenAfterClose = null;
					this.cancelPopoutMotion();
					this.captureStates.publish();
					if (reopen && this.popoutHidden) this.requestCapture(reopen.trigger);
				}
			}
		})().catch(error => {
			console.error("Chronote: failed to hide capture window", error);
		});
	}

	private finishHidePopout(bw: ElectronBrowserWindow) {
		if (bw.isDestroyed()) return;
		bw.setOpacity(0);
		bw.setIgnoreMouseEvents(true);
		bw.setSkipTaskbar(true);
		this.popoutHidden = true;
		let focused = false;
		try {
			focused = bw.isFocused();
		} catch {
			focused = true;
		}
		if (focused) {
			if (this.previousApp && this.previousApp !== OBSIDIAN_BUNDLE_ID) {
				activateApp(this.previousApp);
			} else if (process.platform === "darwin") {
				const mainBW = (window as PopoutWindow).electronWindow;
				if (mainBW && !mainBW.isDestroyed()) mainBW.focus();
			}
		}
		bw.hide();
		this.previousApp = null;
		this.clearFocusReleaseTimer();
		this.focusReleaseTimer = window.setTimeout(() => {
			this.focusReleaseTimer = null;
			if (this.popoutHidden && !bw.isDestroyed()) bw.setFocusable(false);
		}, 300);
	}

	/** Snapshot the frontmost app so hiding can return focus to it. */
	private async rememberPreviousApp() {
		this.previousApp = await frontmostAppBundleId();
	}

	private clearFocusReleaseTimer() {
		if (this.focusReleaseTimer !== null) {
			window.clearTimeout(this.focusReleaseTimer);
			this.focusReleaseTimer = null;
		}
	}

	private revealPopout(anchor: ScreenBounds | null) {
		void this.showPopoutFrom(anchor).catch(error => {
			console.error("Chronote: failed to show capture window", error);
			new Notice("Chronote：无法打开记录窗口，请查看开发者控制台。");
		});
	}

	private clearPendingOpen() {
		if (this.pendingOpenTimer !== null) {
			window.clearTimeout(this.pendingOpenTimer);
			this.pendingOpenTimer = null;
		}
		this.pendingOpen = false;
		this.pendingOpenTrigger = null;
	}

	/**
	 * False once the popout window is closed. Closing drops the Electron
	 * remote context, so calls on the old BrowserWindow handle throw. Check
	 * the DOM window first and treat any throw as closed.
	 */
	private isPopoutAlive(): boolean {
		const win = this.captureWindow?.win;
		if (!win || win.closed || !this.popoutBW) return false;
		try {
			return !this.popoutBW.isDestroyed();
		} catch {
			return false;
		}
	}

	private resetState() {
		this.detachBoundsListener();
		this.reopenAfterClose = null;
		this.cancelPopoutMotion();
		this.popoutDomCleanup?.();
		this.popoutDomCleanup = null;
		if (this.trySetupTimer !== null) window.clearTimeout(this.trySetupTimer);
		this.trySetupTimer = null;
		this.removeDockToggles();
		this.captureWindow = null;
		this.contentLeaf = null;
		this.clearFocusReleaseTimer();
		this.popoutBW = null;
		this.popoutHidden = false;
		this.steadyBounds = null;
		this.clearPendingOpen();
		this.captureStates.publish();
	}

	private rememberBounds(bounds: ScreenBounds) {
		this.steadyBounds = bounds;
		if (this.settings.bounds && this.boundsMatch(this.settings.bounds, bounds, 0)) return;
		this.settings.bounds = bounds;
		void this.saveSettings().catch(error => console.error("Chronote: failed to save window bounds", error));
	}

	private attachBoundsListener(bw: ElectronBrowserWindow) {
		const handler = () => {
			if (this.popoutHidden || this.popoutMotion) return;
			if (this.boundsSaveTimer !== null) {
				window.clearTimeout(this.boundsSaveTimer);
			}
			this.boundsSaveTimer = window.setTimeout(() => {
				this.boundsSaveTimer = null;
				if (!this.popoutBW || this.popoutBW.isDestroyed()) return;
				if (this.popoutHidden || this.popoutMotion) return;
				this.rememberBounds(readWindowBounds(this.popoutBW));
			}, 400);
		};
		this.boundsListener = handler;
		bw.on("resize", handler);
		bw.on("move", handler);
	}

	private detachBoundsListener() {
		if (this.boundsSaveTimer !== null) {
			window.clearTimeout(this.boundsSaveTimer);
			this.boundsSaveTimer = null;
			if (this.popoutBW && this.isPopoutAlive() && !this.popoutHidden && !this.popoutMotion) {
				try {
					this.rememberBounds(readWindowBounds(this.popoutBW));
				} catch {
					/* ignore */
				}
			}
		}
		if (this.popoutBW && this.boundsListener && this.isPopoutAlive()) {
			try {
				this.popoutBW.off("resize", this.boundsListener);
				this.popoutBW.off("move", this.boundsListener);
			} catch {
				/* ignore */
			}
		}
		this.boundsListener = null;
	}

	private async resolveDailyNote() {
		const internal = (this.app as unknown as {
			internalPlugins: { getPluginById(id: string): { instance?: { options?: { folder?: string; format?: string; template?: string } } } | null };
		}).internalPlugins.getPluginById("daily-notes");
		const opts = internal?.instance?.options ?? {};
		const format = opts.format || "YYYY-MM-DD";
		const folder = opts.folder || "";
		const filename = window.moment().format(format);
		const path = normalizePath(folder ? `${folder}/${filename}.md` : `${filename}.md`);
		let file = this.app.vault.getFileByPath(path);
		if (!file) {
			const dir = path.substring(0, path.lastIndexOf("/"));
			if (dir && !this.app.vault.getAbstractFileByPath(dir)) {
				await this.app.vault.createFolder(dir);
			}
			let body = "";
			if (opts.template) {
				const tplPath = normalizePath(opts.template.endsWith(".md") ? opts.template : `${opts.template}.md`);
				const tpl = this.app.vault.getFileByPath(tplPath);
				if (tpl) body = await this.app.vault.read(tpl);
			}
			file = await this.app.vault.create(path, body);
		}
		return file;
	}

	/** Loads whatever the capture mode says into the given leaf. */
	private async applyCapture(leaf: WorkspaceLeaf) {
		await leaf.setViewState({ type: CAPTURE_VIEW_TYPE, active: true });
	}

	private async applyOriginalCapture(leaf: WorkspaceLeaf) {
		if (this.settings.mode === "active") {
			const activeFile = this.app.workspace.getActiveFile();
			if (activeFile) {
				await leaf.openFile(activeFile);
			}
		} else if (this.settings.mode === "fixed") {
			const filePath = normalizePath(this.settings.fixedNotePath);
			let file = this.app.vault.getFileByPath(filePath);
			if (!file) {
				const folder = filePath.substring(0, filePath.lastIndexOf("/"));
				if (folder && !this.app.vault.getAbstractFileByPath(folder)) {
					await this.app.vault.createFolder(folder);
				}
				file = await this.app.vault.create(filePath, "");
			}
			await leaf.openFile(file);
		} else if (this.settings.mode === "daily") {
			const file = await this.resolveDailyNote();
			if (file) await leaf.openFile(file);
		} else if (this.settings.mode === "view") {
			const type = this.settings.captureView;
			if (type && this.isViewRegistered(type)) {
				await leaf.setViewState({ type, active: true });
			} else {
				new Notice(`Floating Notes: view "${type || "(none)"}" is not available. Is its plugin enabled?`);
				const file = await this.resolveDailyNote();
				if (file) await leaf.openFile(file);
			}
		} else if (this.settings.mode === "new") {
			const folder = normalizePath(this.settings.newNoteFolder);
			if (!this.app.vault.getAbstractFileByPath(folder)) {
				await this.app.vault.createFolder(folder);
			}
			const title = `Floating Note ${window.moment().format("YYYY-MM-DD HHmmss")}`;
			const file = await this.app.vault.create(normalizePath(`${folder}/${title}.md`), "");
			await leaf.openFile(file);
		}
	}

	async toggleCapture(trigger?: CaptureTrigger) {
		if (this.unloaded) return;
		// A trigger can arrive while Obsidian is still starting up (the local
		// server is listening before the workspace exists). Run it once ready.
		if (!this.app.workspace.layoutReady) {
			this.queuedToggle = true;
			this.queuedTrigger = trigger ?? null;
			return;
		}

		if (this.trySetupTimer !== null) return;
		this.clearBlurHide();
		if (this.captureWindow && !this.isPopoutAlive()) {
			// Closed with the window's close button. Forget it and open a fresh
			// popout below, instead of acting on the dead one.
			this.resetState();
		}
		if (this.popoutMotion === "closing") this.reopenAfterClose = { trigger };
		if (this.popoutMotion) return;
		if (trigger) this.rememberAnchor(trigger);

		if (this.captureWindow) {
			if (!this.popoutBW) return;
			if (!this.popoutHidden) {
				this.hidePopout();
			} else {
				if (this.settings.reapplyOnShow) {
					const leaf = this.hostLeaf();
					if (leaf) await this.applyCapture(leaf);
					this.markContentViewAsNavigation();
				}
				void this.rememberPreviousApp();
				await this.showPopoutFrom(trigger?.anchor ?? null);
			}
			return;
		}

		if (this.pendingOpen) return;
		// After a hot reload, views can finish restoring after onLayoutReady.
		const restored = this.findExistingPopout();
		if (restored) {
			this.adoptPopout(restored, { restoreBounds: false, focus: true, trigger });
			return;
		}
		this.pendingOpen = true;
		this.pendingOpenTrigger = trigger ?? null;
		// Safety net: if "window-open" never arrives, do not block future toggles.
		this.pendingOpenTimer = window.setTimeout(() => {
			this.clearPendingOpen();
		}, 5000);

		this.previousApp = await frontmostAppBundleId();
		if (this.unloaded) return;
		const leaf = this.app.workspace.getLeaf("window");
		this.contentLeaf = leaf;

		await this.applyCapture(leaf);
		this.markContentViewAsNavigation();
		this.renderDockToggles();
		if (this.popoutBW && !this.popoutMotion && !this.popoutHidden) this.captureView()?.focusEditor();

		await this.applySidePanelSetting();
	}
}

class NotePicker extends FuzzySuggestModal<TFile> {
 constructor(app: App, private selected: (file: TFile) => void) { super(app); this.setPlaceholder("搜索并选择笔记"); }
 getItems() { return this.app.vault.getMarkdownFiles(); }
 getItemText(file: TFile) { return file.path; }
 onChooseItem(file: TFile) { this.selected(file); }
}

class FloatingNotesSettingTab extends PluginSettingTab {
 constructor(app: App, private plugin: FloatingNotesPlugin) { super(app, plugin); }
 display() {
  const el = this.containerEl;
  el.empty();
  new Setting(el).setName("记录位置").setHeading();
  new Setting(el).setName("记录模式").setDesc("选择保存记录的位置。")
   .addDropdown(d => d.addOption("daily", "日志：每天一个文件")
    .addOption("note", "追加到指定笔记")
    .addOption("new", "每次新建笔记")
    .setValue(this.plugin.settings.captureMode)
    .onChange(async v => { this.plugin.settings.captureMode = v as CaptureSettings["captureMode"]; await this.plugin.saveSettings(); this.display(); }));
  if (this.plugin.settings.captureMode === "daily") {
   new Setting(el).setName("日志文件夹").setDesc("每天自动创建 YYYY-MM-DD.md，路径相对于仓库根目录。")
    .addText(t => t.setPlaceholder("Chronote/Logs").setValue(this.plugin.settings.logFolder)
     .onChange(async v => { this.plugin.settings.logFolder = v.trim(); await this.plugin.saveSettings(); }));
  }
  if (this.plugin.settings.captureMode === "note") {
   new Setting(el).setName("目标笔记").setDesc("仓库内的 Markdown 文件路径；不存在时会创建。")
    .addText(t => t.setPlaceholder("Inbox.md").setValue(this.plugin.settings.targetNote)
     .onChange(async v => { this.plugin.settings.targetNote = v.trim(); await this.plugin.saveSettings(); }))
    .addButton(b => b.setButtonText("选择笔记").onClick(() => new NotePicker(this.app, file => {
     this.plugin.settings.targetNote = file.path; void this.plugin.saveSettings(); this.display();
    }).open()));
  }
  if (this.plugin.settings.captureMode === "new") {
   new Setting(el).setName("新笔记文件夹").setDesc("每条记录保存为一篇带时间的笔记。")
    .addText(t => t.setPlaceholder("Chronote/Notes").setValue(this.plugin.settings.newNoteFolderPath)
     .onChange(async v => { this.plugin.settings.newNoteFolderPath = v.trim(); await this.plugin.saveSettings(); }));
  }
  new Setting(el).setName("高级").setHeading();
  new Setting(el).setName("本机快捷键端口").setDesc("默认 51235；更改后请重新启用插件，同时更新外部快捷键命令。")
   .addText(t => t.setValue(String(this.plugin.settings.port)).onChange(async v => { const n = Number(v); if (Number.isInteger(n) && n > 1024 && n < 65536) { this.plugin.settings.port = n; await this.plugin.saveSettings(); } }));
 }
}
