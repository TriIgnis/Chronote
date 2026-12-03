import { describe, expect, it } from "vitest";
import { clampBallPosition, draggedBallPosition } from "../desktop/position.js";

describe("floating ball position", () => {
 it("keeps a saved position with negative y inside the work area", () => {
  expect(clampBallPosition({ x: 872, y: -66 }, { x: 0, y: 0, width: 1920, height: 1080 }, 76, 8))
   .toEqual({ x: 872, y: 8 });
 });

 it("keeps a dragged position inside the selected display", () => {
  expect(clampBallPosition({ x: -40, y: 1100 }, { x: 0, y: 0, width: 1920, height: 1080 }, 76, 8))
   .toEqual({ x: 8, y: 996 });
 });

 it("computes drag position from the native cursor point", () => {
  expect(draggedBallPosition(
   { x: 100, y: 200, cursorX: 500, cursorY: 400 },
   { x: 540, y: 460 },
   { x: 0, y: 0, width: 1920, height: 1080 },
   76,
   8,
  )).toEqual({ x: 140, y: 260 });
 });
});
