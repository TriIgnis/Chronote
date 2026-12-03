// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { ThemeManager } from "../src/theme/ThemeManager";

describe("Chronote scoped themes", () => {
 beforeEach(() => { document.body.removeAttribute("data-theme"); });

 it("falls back to Paper for an unknown theme without touching the host document", () => {
  const root = document.createElement("div");
  document.body.dataset.theme = "obsidian-host";

  ThemeManager.apply(root, "unknown");

  expect(root.dataset.theme).toBe("paper");
  expect(root.style.getPropertyValue("--chronote-success")).toBe("#247A4B");
  expect(root.style.getPropertyValue("--chronote-warning")).toBe("#845300");
  expect(document.body.dataset.theme).toBe("obsidian-host");
 });

 it.each(["midnight", "system"])("applies %s to the Chronote root only", theme => {
  const root = document.createElement("div");

  ThemeManager.apply(root, theme);

  expect(root.dataset.theme).toBe(theme);
  expect(document.body.hasAttribute("data-theme")).toBe(false);
  expect(root.style.getPropertyValue("--chronote-paper")).toBe(theme === "midnight" ? "#211C19" : "");
  expect(root.style.getPropertyValue("--chronote-success")).toBe(theme === "midnight" ? "#78D394" : "");
  expect(root.style.getPropertyValue("--chronote-warning")).toBe(theme === "midnight" ? "#E8BA63" : "");
 });

 it("clears Chronote color overrides when switching back to the Obsidian theme", () => {
  const root = document.createElement("div");
  ThemeManager.apply(root, "midnight");

  ThemeManager.apply(root, "system");

  expect(root.dataset.theme).toBe("system");
  expect(root.style.getPropertyValue("--chronote-paper")).toBe("");
 });
});
