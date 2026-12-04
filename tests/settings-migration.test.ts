import { describe, expect, it } from "vitest";
import { migratePluginData } from "../src/storage/PluginDataStore";

describe("plugin settings migration", () => {
 it("keeps existing settings and unknown fields from v0.1", () => {
  expect(migratePluginData({ captureMode: "note", targetNote: "Research.md", custom: "preserve" })).toEqual({ schemaVersion: 1, captureMode: "note", targetNote: "Research.md", custom: "preserve" });
 });
 it("refuses to silently overwrite newer data", () => {
  expect(() => migratePluginData({ schemaVersion: 2, future: "data" })).toThrow("数据版本过新");
 });
 it("also preserves an unsupported future draft by refusing to start", () => {
  expect(() => migratePluginData({ schemaVersion: 1, draft: { schemaVersion: 2, content: "keep" } })).toThrow("草稿版本过新");
 });
 it("does not silently discard malformed draft data", () => {
  expect(() => migratePluginData({ draft: { schemaVersion: 1, content: "keep" } })).toThrow("草稿数据无效");
 });
 it("does not overwrite a malformed root data value", () => {
  expect(() => migratePluginData(["valuable"] as unknown as Record<string, unknown>)).toThrow("插件数据无效");
 });
 it("accepts an archived legacy draft without the optional History timestamp", () => {
  const draft = {
   schemaVersion: 1,
   draftId: "f4ed7bd6-93c1-4dc0-bb53-76c29c7d1e3c",
   content: "legacy draft",
   createdAt: "2026-11-29T10:00:00.000Z",
   updatedAt: "2026-11-29T10:01:00.000Z",
   targetMode: "note",
   targetPath: "Inbox.md",
   archivePath: "Inbox.md",
   archiveTime: "10:01:00",
  };

  expect(migratePluginData({ draft })).toMatchObject({ schemaVersion: 1, draft });
 });
 it("preserves a valid ISO timestamp on a pending archive", () => {
  const draft = {
   schemaVersion: 1,
   draftId: "f4ed7bd6-93c1-4dc0-bb53-76c29c7d1e3c",
   content: "pending archive",
   createdAt: "2026-11-29T10:00:00.000Z",
   updatedAt: "2026-11-29T10:01:00.000Z",
   targetMode: "note",
   targetPath: "Inbox.md",
   archivePath: "Inbox.md",
   archiveTime: "10:01:00",
   archiveTimestamp: "2026-11-29T10:01:00.123Z",
  };

  expect(migratePluginData({ draft })).toMatchObject({ schemaVersion: 1, draft });
 });
});
