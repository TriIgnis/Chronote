import { describe, expect, it } from "vitest";
import { ballBounds, clampBallPosition, draggedBallPosition } from "../desktop/position.js";

describe("floating ball position", () => {
 it("keeps the native window size fixed while rounding its position", () => {
  expect(ballBounds({ x: 24.4, y: 16.7 }, 76)).toEqual({ x: 24, y: 17, width: 76, height: 76 });
 });

 it("keeps a saved position with negative y inside the work area", () => {
  expect(clampBallPosition({ x: 872, y: -66 }, { x: 0, y: 0, width: 1920, height: 1080 }, 76, 8))
   .toEqual({ x: 872, y: 8 });
 });

 it("keeps a dragged position inside the selected display", () => {
  expect(clampBallPosition({ x: -40, y: 1100 }, { x: 0, y: 0, width: 1920, height: 1080 }, 76, 8))
   .toEqual({ x: 8, y: 996 });
 });

 it("keeps the ball stationary across repeated updates with a stationary native cursor", () => {
  const moving = { x: 798, y: 8, cursorX: 850, cursorY: 46 };
  expect([
   draggedBallPosition(moving, { x: 850, y: 46 }),
   draggedBallPosition(moving, { x: 850, y: 46 }),
  ]).toEqual([{ x: 798, y: 8 }, { x: 798, y: 8 }]);
 });

 it("moves from the starting position by the native cursor delta", () => {
  expect(draggedBallPosition(
   { x: 100, y: 200, cursorX: 120, cursorY: 220 },
   { x: 144, y: 208 },
  )).toEqual({ x: 124, y: 188 });
 });

 it("lets the ball follow the cursor across a display edge before release clamping", () => {
  expect(draggedBallPosition(
   { x: 1836, y: 300, cursorX: 1874, cursorY: 338 },
   { x: 1922, y: 338 },
  )).toEqual({ x: 1884, y: 300 });
 });
});
