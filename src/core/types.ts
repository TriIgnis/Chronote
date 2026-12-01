export interface CaptureSettings {
 captureMode: "daily" | "note" | "new";
 logFolder: string;
 targetNote: string;
 newNoteFolderPath: string;
}

export interface CaptureViewSettings extends CaptureSettings {
 autoStartBall: boolean;
 ballExecutable: string;
 alwaysOnTop: boolean;
 hideTabBar: boolean;
 opacity: number;
 windowMotion?: "system" | "on" | "off";
}

export type CaptureViewSettingsPatch = Partial<Pick<CaptureViewSettings,
 "autoStartBall" | "ballExecutable" | "alwaysOnTop" | "hideTabBar" | "opacity" | "windowMotion">>;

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
