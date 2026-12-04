import { describe, expect, it } from "vitest";
import { parseHistoryFile } from "../src/history/HistoryParser";

const firstId = "f4ed7bd6-93c1-4dc0-bb53-76c29c7d1e3c";
const secondId = "0a1c2e84-c205-43aa-9dd4-8a196acdb4f4";

describe("HistoryParser", () => {
 it("uses Chronote UUID markers rather than Markdown headings as record boundaries", () => {
  const markdown = [
   "unrelated note content",
   `<!-- chronote:${firstId} -->`,
   "## 09:10:11",
   "",
   "# 训练计划",
   "正文第一段。",
   "",
   "## 实验目标",
   "目标内容。",
   "",
   "## 实验结果",
   "结果内容。",
   `<!-- chronote:${secondId} -->`,
   "## 12:30:45",
   "",
   "没有标题的简短记录。",
   "",
  ].join("\n");

  const records = parseHistoryFile("Chronote/Logs/2026-12-04.md", markdown);

  expect(records).toHaveLength(2);
  expect(records[0]).toMatchObject({
   id: firstId,
   title: "训练计划",
   summary: "正文第一段。",
   dateKey: "2026-12-04",
   timeLabel: "09:10:11",
   filePath: "Chronote/Logs/2026-12-04.md",
   recordType: null,
   project: null,
  });
  expect(records[0].content).toContain("## 实验目标\n目标内容。");
  expect(records[0].content).toContain("## 实验结果\n结果内容。");
  expect(records[0].endOffset).toBe(records[1].startOffset);
  expect(records[1]).toMatchObject({ id: secondId, title: "没有标题的简短记录。", timeLabel: "12:30:45" });
 });

 it("keeps the date unknown for legacy records in a note without date metadata", () => {
  const [record] = parseHistoryFile("Inbox.md", `<!-- chronote:${firstId} -->\n## 15:18:32\n\n过去的想法。\n`);

  expect(record).toMatchObject({ dateKey: null, timestamp: null, timeLabel: "15:18:32" });
 });

 it("uses new ISO metadata when a record is stored in a note without a dated filename", () => {
  const [record] = parseHistoryFile("Inbox.md", [
   `<!-- chronote:${firstId} -->`,
   "<!-- chronote-time:2026-12-04T09:10:11.000Z -->",
   "## 17:10:11",
   "",
   "新的准确时间记录。",
   "",
  ].join("\n"));

  expect(record).toMatchObject({
   timestamp: Date.parse("2026-12-04T09:10:11.000Z"),
   dateKey: new Intl.DateTimeFormat("en-CA").format(new Date("2026-12-04T09:10:11.000Z")),
   timeLabel: new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .format(new Date("2026-12-04T09:10:11.000Z")),
  });
 });

 it("infers a timestamp from the Chronote new-note filename when legacy metadata is absent", () => {
  const [record] = parseHistoryFile(`Notes/2026-12-04 09-10-11 ${firstId}.md`, [
   `<!-- chronote:${firstId} -->`,
   "## 09:10:11",
   "",
   "从旧版新建笔记恢复的记录。",
  ].join("\n"));

  expect(record.dateKey).toBe("2026-12-04");
  expect(record.timeLabel).toBe("09:10:11");
  expect(record.timestamp).not.toBeNull();
 });

 it("ignores malformed markers and shows a duplicate UUID only once per file", () => {
  const markdown = [
   "<!-- chronote:not-a-uuid -->",
   "## 08:00:00",
   "",
   "ignored",
   `<!-- chronote:${firstId} -->`,
   "## 09:00:00",
   "",
   "first copy",
   `<!-- chronote:${firstId} -->`,
   "## 10:00:00",
   "",
   "duplicate copy",
  ].join("\n");

  const records = parseHistoryFile("Inbox.md", markdown);

  expect(records).toHaveLength(1);
  expect(records[0].content).toContain("first copy");
  expect(records[0].content).not.toContain("duplicate copy");
 });

 it("keeps an empty valid record visible without treating malformed IDs as records", () => {
  const records = parseHistoryFile("Inbox.md", [
   "<!-- chronote:not-a-uuid -->",
   `<!-- chronote:${firstId} -->`,
   "## 09:00:00",
   "",
  ].join("\n"));

  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({ id: firstId, content: "", title: "空记录", summary: "" });
 });

 it("does not treat a UUID marker quoted inside a fenced code block as a record boundary", () => {
  const markdown = [
   `<!-- chronote:${firstId} -->`,
   "## 09:00:00",
   "",
   "代码示例：",
   "```markdown",
   `<!-- chronote:${secondId} -->`,
   "## 10:00:00",
   "```",
   "",
   "继续正文。",
  ].join("\n");

  const records = parseHistoryFile("Inbox.md", markdown);

  expect(records).toHaveLength(1);
  expect(records[0].content).toContain(`<!-- chronote:${secondId} -->`);
  expect(records[0].content).toContain("继续正文。");
 });
});
