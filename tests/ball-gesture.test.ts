// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const script = readFileSync("desktop/ball.js", "utf8");

function ball() {
 document.body.innerHTML = '<button id="ball"></button><span id="status"></span>';
 const button = document.querySelector("button")!;
 const bridge = {
  startMove: vi.fn(), move: vi.fn(), endMove: vi.fn(), toggle: vi.fn(), menu: vi.fn(),
  onStatus: vi.fn(), onCaptureState: vi.fn(),
 };
 Object.assign(window, { chronote: bridge });
 button.setPointerCapture = vi.fn();
 button.releasePointerCapture = vi.fn();
 window.eval(script);
 const pointer = (type: string, x: number, id = 1) => {
  const event = new MouseEvent(type, { screenX: x, screenY: 100, detail: 1 });
  Object.defineProperty(event, "pointerId", { value: id });
  button.dispatchEvent(event);
 };
 return { bridge, button, pointer };
}

afterEach(() => { document.body.replaceChildren(); });

describe("ball pointer interactions", () => {
 it("associates the floating ball with its live connection status", () => {
  const html = readFileSync("desktop/ball.html", "utf8");
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const button = parsed.querySelector<HTMLButtonElement>("#ball");

  expect(button?.getAttribute("aria-describedby")).toBe("status");
  expect(parsed.querySelector("#status")?.getAttribute("role")).toBe("status");
 });

 it("activates on click and keeps keyboard activation available", () => {
  const { bridge, button, pointer } = ball();
  pointer("pointerdown", 100);
  pointer("pointerup", 103);
  expect(bridge.toggle).toHaveBeenCalledTimes(1);
  button.click();
  expect(bridge.toggle).toHaveBeenCalledTimes(2);
 });

 it("uses the release position even if no pointermove was delivered", () => {
  const { bridge, pointer } = ball();
  pointer("pointerdown", 100);
  pointer("pointerup", 142);
  expect(bridge.move).toHaveBeenLastCalledWith({ x: 142, y: 100 });
  expect(bridge.endMove).toHaveBeenCalledWith(true, { x: 142, y: 100 });
  expect(bridge.toggle).not.toHaveBeenCalled();
 });

 it("starts dragging from screen coordinates without a movement delta", () => {
  const { bridge, pointer } = ball();
  pointer("pointerdown", 100);
  pointer("pointermove", 142);

  expect(bridge.move).toHaveBeenLastCalledWith({ x: 142, y: 100 });
  expect(bridge.endMove).not.toHaveBeenCalled();
  expect(bridge.toggle).not.toHaveBeenCalled();
 });

 it("keeps drag active when the cursor returns to the starting point", () => {
  const { bridge, pointer } = ball();
  pointer("pointerdown", 100);
  pointer("pointermove", 140);
  pointer("pointerup", 100);
  expect(bridge.move).toHaveBeenLastCalledWith({ x: 100, y: 100 });
  expect(bridge.endMove).toHaveBeenCalledWith(true, { x: 100, y: 100 });
  expect(bridge.toggle).not.toHaveBeenCalled();
 });

 it("recovers when the same pointer starts a new gesture after its release was lost", () => {
  const { bridge, button, pointer } = ball();
  pointer("pointerdown", 100, 1);
  pointer("pointermove", 142, 1);
  pointer("pointerdown", 300, 1);
  pointer("pointerup", 300, 1);

  expect(bridge.endMove.mock.calls).toEqual([
   [true, { x: 142, y: 100 }],
   [false, { x: 300, y: 100 }],
  ]);
  expect(bridge.toggle).toHaveBeenCalledTimes(1);
  expect(button.dataset.gesture).toBeUndefined();
 });

 it("releases a stale drag when the ball window loses focus", () => {
  const { bridge, button, pointer } = ball();
  pointer("pointerdown", 100, 1);
  pointer("pointermove", 142, 1);
  window.dispatchEvent(new Event("blur"));

  expect(bridge.endMove).toHaveBeenCalledWith(true, { x: 142, y: 100 });
  expect(button.dataset.gesture).toBeUndefined();
  pointer("pointerdown", 300, 1);
  pointer("pointerup", 300, 1);
  expect(bridge.toggle).toHaveBeenCalledOnce();
 });

 it("ignores another pointer and releases a cancelled drag exactly once", () => {
  const { bridge, button, pointer } = ball();
  pointer("pointerdown", 100);
  pointer("pointermove", 142);
  expect(button.dataset.gesture).toBe("dragging");
  pointer("pointerdown", 150, 2);
  pointer("lostpointercapture", 150, 2);
  expect(bridge.endMove).not.toHaveBeenCalled();
  pointer("pointercancel", 142);
  pointer("lostpointercapture", 142);
  expect(button.dataset.gesture).toBeUndefined();
  expect(bridge.endMove.mock.calls).toEqual([[true, { x: 142, y: 100 }]]);
  expect(bridge.toggle).not.toHaveBeenCalled();
 });

 it("applies true window phases independently of the pointer and honors zero duration", () => {
  const { bridge, button, pointer } = ball();
  const update = bridge.onCaptureState.mock.calls[0][0];
  update({ phase: "opening", duration: 300, breathing: true });
  expect(button.dataset.phase).toBe("opening");
  expect(button.getAttribute("aria-expanded")).toBe("true");
  expect(button.style.getPropertyValue("--window-duration")).toBe("300ms");
  pointer("pointerdown", 100);
  update({ phase: "closing", duration: 0, breathing: false });
  expect(button.dataset.gesture).toBe("pressed");
  expect(button.dataset.phase).toBe("closing");
  expect(button.style.getPropertyValue("--window-duration")).toBe("0ms");
  expect(button.dataset.breathing).toBe("false");
  expect(button.dataset.motion).toBe("off");
  pointer("pointercancel", 100);
  update({ phase: "closed", duration: 0, breathing: false });
  expect(button.dataset.gesture).toBeUndefined();
  expect(button.getAttribute("aria-expanded")).toBe("false");
 });
});
