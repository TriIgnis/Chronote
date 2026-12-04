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
 it("stores an optional exact timestamp without changing the UUID idempotency marker", () => {
  const timestamp = "2026-12-04T09:10:11.000Z";
  const entry = appendEntry("", "idea", "17:10:11", "f4ed7bd6-93c1-4dc0-bb53-76c29c7d1e3c", timestamp);

  expect(entry).toBe([
   "<!-- chronote:f4ed7bd6-93c1-4dc0-bb53-76c29c7d1e3c -->",
   "<!-- chronote-time:2026-12-04T09:10:11.000Z -->",
   "## 17:10:11",
   "",
   "idea",
   "",
  ].join("\n"));
  expect(appendEntry(entry, "idea", "17:10:11", "f4ed7bd6-93c1-4dc0-bb53-76c29c7d1e3c", timestamp)).toBe(entry);
 });
 it("ignores invalid optional timestamp metadata", () => {
  expect(appendEntry("", "idea", "09:10:11", "draft-123", "yesterday"))
   .toBe("<!-- chronote:draft-123 -->\n## 09:10:11\n\nidea\n");
 });
});
