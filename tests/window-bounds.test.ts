import { describe, expect, it } from "vitest";
import { interpolateBounds, preferredCaptureBounds, windowBoundsAroundAnchor } from "../src/window/WindowBounds";

describe("capture window bounds", () => {
 it("uses 460 × 420 for a fresh window at the native origin", () => {
  const native = { x: 240, y: -40, width: 800, height: 600 };
  expect(preferredCaptureBounds(native, null)).toEqual({ x: 240, y: -40, width: 460, height: 420 });
 });

 it("uses the saved rectangle when reopening a resized window", () => {
  const native = { x: 240, y: -40, width: 800, height: 600 };
  const saved = { x: -400, y: 180, width: 335, height: 275 };
  expect(preferredCaptureBounds(native, saved)).toEqual(saved);
 });

 it("opens beside the ball while staying in its display work area", () => {
  const bounds = windowBoundsAroundAnchor(
   { x: 1100, y: 250, width: 76, height: 76 },
   { width: 440, height: 380 },
   { x: 0, y: 0, width: 1200, height: 800 },
  );

  expect(bounds).toEqual({ x: 652, y: 98, width: 440, height: 380 });
 });

 it("interpolates every window edge deterministically", () => {
  expect(interpolateBounds(
   { x: 100, y: 200, width: 76, height: 76 },
   { x: 400, y: 100, width: 440, height: 380 },
   0.5,
  )).toEqual({ x: 250, y: 150, width: 258, height: 228 });
 });

 it("keeps a user-resized window smaller than the default", () => {
  expect(windowBoundsAroundAnchor(
   { x: 100, y: 200, width: 76, height: 76 },
   { width: 300, height: 240 },
   { x: 0, y: 0, width: 1200, height: 800 },
  )).toEqual({ x: 184, y: 118, width: 300, height: 240 });
 });
});
