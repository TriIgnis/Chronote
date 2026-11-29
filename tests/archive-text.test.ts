import { describe, expect, it } from "vitest";
import { appendEntry } from "../src/storage/ArchiveText";

describe("archive retry", () => {
 it("does not append the same draft twice", () => {
  const once = appendEntry("existing\n", "idea", "09:10:11", "draft-123");
  expect(once).toContain("## 09:10:11\n\nidea");
  expect(appendEntry(once, "idea", "09:10:11", "draft-123")).toBe(once);
 });
 it("allows a different draft with identical text", () => {
  const once = appendEntry("", "idea", "09:10:11", "first");
  const twice = appendEntry(once, "idea", "09:10:11", "second");
  expect(twice.match(/## 09:10:11/g)).toHaveLength(2);
 });
});
