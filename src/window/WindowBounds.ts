import { ScreenBounds } from "../core/types";

export interface WindowSize {
 width: number;
 height: number;
}

export const DEFAULT_CAPTURE_WINDOW_SIZE: WindowSize = { width: 460, height: 420 };

export interface WorkArea extends WindowSize {
 x: number;
 y: number;
}

export function preferredCaptureBounds(nativeBounds: ScreenBounds, savedBounds: ScreenBounds | null): ScreenBounds {
 if (savedBounds) return savedBounds;
 return { ...nativeBounds, ...DEFAULT_CAPTURE_WINDOW_SIZE };
}

export function clampBounds(bounds: ScreenBounds, workArea: WorkArea): ScreenBounds {
 const { width, height } = bounds;
 const fittedWidth = Math.min(workArea.width, width);
 const fittedHeight = Math.min(workArea.height, height);
 const maxX = workArea.x + workArea.width - fittedWidth;
 const maxY = workArea.y + workArea.height - fittedHeight;
 return {
  x: Math.round(Math.max(workArea.x, Math.min(bounds.x, maxX))),
  y: Math.round(Math.max(workArea.y, Math.min(bounds.y, maxY))),
  width: Math.round(fittedWidth),
  height: Math.round(fittedHeight),
 };
}

export function windowBoundsAroundAnchor(anchor: ScreenBounds, size: WindowSize, workArea: WorkArea): ScreenBounds {
 const width = Math.min(workArea.width, Math.max(1, size.width));
 const height = Math.min(workArea.height, Math.max(1, size.height));
 const centerY = anchor.y + anchor.height / 2;
 const gap = 8;
 const spaceLeft = anchor.x - workArea.x;
 const spaceRight = workArea.x + workArea.width - anchor.x - anchor.width;
 const placeLeft = spaceLeft >= width + gap || spaceLeft >= spaceRight;
 const x = placeLeft ? anchor.x - width - gap : anchor.x + anchor.width + gap;
 return clampBounds({ x, y: centerY - height / 2, width, height }, workArea);
}

export function interpolateBounds(from: ScreenBounds, to: ScreenBounds, progress: number): ScreenBounds {
 const amount = Math.max(0, Math.min(1, progress));
 const interpolate = (start: number, end: number) => Math.round(start + (end - start) * amount);

 return {
  x: interpolate(from.x, to.x),
  y: interpolate(from.y, to.y),
  width: interpolate(from.width, to.width),
  height: interpolate(from.height, to.height),
 };
}
