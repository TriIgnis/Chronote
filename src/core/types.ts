export interface CaptureSettings {
 captureMode: "daily" | "note" | "new";
 logFolder: string;
 targetNote: string;
 newNoteFolderPath: string;
}

export type ThemeId = "paper" | "midnight" | "system";

export interface CaptureViewSettings extends CaptureSettings {
 theme: ThemeId;
 autoStartBall: boolean;
 ballExecutable: string;
 alwaysOnTop: boolean;
 hideTabBar: boolean;
 autoHideAfterArchive?: boolean;
 opacity: number;
 ballBreathing?: boolean;
 ballSnapToEdge?: boolean;
 windowMotion?: "system" | "on" | "off";
}

export type CaptureViewSettingsPatch = Partial<Pick<CaptureViewSettings,
 "theme" |
 "autoStartBall" | "ballExecutable" | "ballBreathing" | "ballSnapToEdge" |
 "alwaysOnTop" | "hideTabBar" | "autoHideAfterArchive" | "opacity" | "windowMotion">>;

export interface ScreenBounds {
 x: number;
 y: number;
 width: number;
 height: number;
}

export interface CaptureTrigger {
 version: 1;
 source: "ball" | "tray";
 anchor: ScreenBounds | null;
 workArea?: ScreenBounds;
 action?: "anchor";
}

export interface CaptureState {
 phase: "closed" | "opening" | "open" | "closing";
 duration: number;
 breathing: boolean;
 snapToEdge: boolean;
}
