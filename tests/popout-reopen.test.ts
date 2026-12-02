// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import Chronote, { openingPopoutOpacity } from "../main.ts";
import type { CaptureTrigger } from "../src/core/types";
import { DraftStore } from "../src/storage/DraftStore";

const bounds = { x: 100, y: 200, width: 440, height: 380 };
const trigger: CaptureTrigger = {
 version: 1,
 source: "ball",
 anchor: { x: 800, y: 200, width: 76, height: 76 },
};

function openPopout() {
 let visible = true;
 const nativeWindow = {
  getBounds: () => bounds,
  setBounds() {},
  setSize() {},
  isDestroyed: () => false,
  isVisible: () => visible,
  isFocused: () => visible,
  showInactive: () => { visible = true; },
  hide: () => { visible = false; },
  setOpacity() {},
  setIgnoreMouseEvents() {},
  setSkipTaskbar() {},
  setFocusable() {},
  focus() {},
 };
 const plugin = Object.assign(new Chronote(), {
  app: { workspace: { layoutReady: true, iterateAllLeaves() {}, getLeavesOfType: () => [] } },
  captureWindow: { win: { closed: false, document } },
  popoutBW: nativeWindow,
  draftStore: new DraftStore(null, async () => {}),
 });
 plugin.settings = { bounds: null, windowMotion: "off", opacity: 1 } as typeof plugin.settings;
 vi.spyOn(plugin, "saveSettings").mockResolvedValue();
 vi.spyOn(plugin, "workAreaFor" as never).mockReturnValue({ x: 0, y: 0, width: 1200, height: 800 } as never);
 return { plugin, nativeWindow };
}

describe("reopening the capture popout", () => {
 it("restores native opacity before showing a Linux window after hiding", () => {
  expect(openingPopoutOpacity("linux", false, 0.8)).toBe(0.8);
  expect(openingPopoutOpacity("win32", false, 0.8)).toBe(0);
  expect(openingPopoutOpacity("win32", true, 0.8)).toBe(0.8);
 });

 it("reopens after a ball click received during the close animation", async () => {
  const { plugin, nativeWindow } = openPopout();
  const phases: Array<[string, number]> = [];
  const states = plugin["captureStates"];
  vi.spyOn(states, "publish").mockImplementation(() => {
   const { phase, duration } = plugin["captureState"]();
   phases.push([phase, duration]);
  });
  let finishClosing!: () => void;
  const closing = new Promise<void>(resolve => { finishClosing = resolve; });
  vi.spyOn(plugin, "animatePopout" as never)
   .mockReturnValueOnce(closing as never)
   .mockImplementation(() => Promise.resolve());

  await plugin.toggleCapture(trigger);
  await plugin.toggleCapture(trigger);
  finishClosing();
  await closing;
  await vi.waitFor(() => expect(phases).toEqual([["closing", 0], ["closed", 0], ["opening", 0], ["open", 0]]));
  expect(nativeWindow.isVisible()).toBe(true);
  expect(plugin["popoutHidden"]).toBe(false);
  expect(plugin["popoutMotion"]).toBeNull();
 });

 it("publishes the settled window state when a close is interrupted by a native failure", async () => {
  const { plugin, nativeWindow } = openPopout();
  plugin.settings.windowMotion = "on";
  vi.spyOn(plugin, "animatePopout" as never).mockRejectedValueOnce(new Error("native failure") as never);
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  const input = vi.spyOn(nativeWindow, "setIgnoreMouseEvents");
  const phases: Array<[string, number]> = [];
  vi.spyOn(plugin["captureStates"], "publish").mockImplementation(() => {
   const { phase, duration } = plugin["captureState"]();
   phases.push([phase, duration]);
  });
  try {
   await plugin.toggleCapture(trigger);
   await vi.waitFor(() => expect(phases).toEqual([["closing", 300], ["open", 300]]));
   expect(nativeWindow.isVisible()).toBe(true);
   expect(input).toHaveBeenLastCalledWith(false);
  } finally { consoleError.mockRestore(); }
 });

 it("reports closed if the native window cannot be shown and allows a retry", async () => {
  const { plugin, nativeWindow } = openPopout();
  await plugin.toggleCapture(trigger);
  await vi.waitFor(() => expect(plugin["captureState"]().phase).toBe("closed"));
  vi.spyOn(nativeWindow, "showInactive").mockImplementationOnce(() => { throw new Error("show failed"); });
  await expect(plugin.toggleCapture(trigger)).rejects.toThrow("show failed");
  expect(plugin["captureState"]().phase).toBe("closed");
  await plugin.toggleCapture(trigger);
  expect(plugin["captureState"]().phase).toBe("open");
 });

 it("can reopen and hide again after the source of saved Electron bounds disappears", async () => {
  const { plugin, nativeWindow } = openPopout();
  let released = false;
  const firstBounds = { ...bounds, get x() {
   if (released) throw new Error("IPC method called after context was released");
   return bounds.x;
  } };
  nativeWindow.getBounds = () => firstBounds;
  await plugin.toggleCapture(trigger);
  await vi.waitFor(() => expect(nativeWindow.isVisible()).toBe(false));

  released = true;
  nativeWindow.getBounds = () => bounds;
  await plugin.toggleCapture(trigger);
  expect(nativeWindow.isVisible()).toBe(true);
  await plugin.toggleCapture(trigger);
  await vi.waitFor(() => expect(nativeWindow.isVisible()).toBe(false));
 });
});
