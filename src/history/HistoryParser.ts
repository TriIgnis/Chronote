const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const RECORD_MARKER_LINE = new RegExp(`^<!--\\s*chronote:(${UUID})\\s*-->[ \\t]*$`, "i");
const TIME_METADATA = /^<!--\s*chronote-time:([^\s>]+)\s*-->$/;
const TIME_HEADING = /^##\s+(\d{2}:\d{2}:\d{2})\s*$/;

export interface HistoryRecord {
 id: string;
 content: string;
 title: string;
 summary: string;
 timestamp: number | null;
 dateKey: string | null;
 timeLabel: string | null;
 filePath: string;
 startOffset: number;
 endOffset: number;
 contentStartOffset: number;
 startLine: number;
 endLine: number;
 contentLine: number;
 recordType: string | null;
 project: string | null;
 searchText: string;
}

interface InferredDate {
 dateKey: string | null;
 time: string | null;
}

function localDateKey(date: Date): string {
 const pad = (value: number) => String(value).padStart(2, "0");
 return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function localTimeLabel(date: Date): string {
 const pad = (value: number) => String(value).padStart(2, "0");
 return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function isDateKey(value: string): boolean {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
	if (!match) return false;
	const [, year, month, day] = match.map(Number);
	const date = new Date(year, month - 1, day);
	return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function localTimestamp(dateKey: string, time: string): number | null {
 const dateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
 const timeParts = /^(\d{2}):(\d{2}):(\d{2})$/.exec(time);
 if (!dateParts || !timeParts) return null;
 const [, year, month, day] = dateParts.map(Number);
 const [, hour, minute, second] = timeParts.map(Number);
 const date = new Date(year, month - 1, day, hour, minute, second, 0);
 if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day ||
     date.getHours() !== hour || date.getMinutes() !== minute || date.getSeconds() !== second) return null;
 return date.getTime();
}

function dateFromPath(filePath: string, id: string): InferredDate {
 const filename = filePath.slice(filePath.lastIndexOf("/") + 1).replace(/\.md$/i, "");
 const newNote = /^(\d{4}-\d{2}-\d{2}) (\d{2})-(\d{2})-(\d{2}) ([0-9a-f-]{36})$/i.exec(filename);
 if (newNote && newNote[5].toLowerCase() === id.toLowerCase() && isDateKey(newNote[1])) {
  return { dateKey: newNote[1], time: `${newNote[2]}:${newNote[3]}:${newNote[4]}` };
 }
 if (isDateKey(filename)) return { dateKey: filename, time: null };
 return { dateKey: null, time: null };
}

function lineAtOffset(lineStarts: readonly number[], offset: number): number {
 let low = 0;
 let high = lineStarts.length;
 while (low < high) {
  const middle = (low + high) >>> 1;
  if (lineStarts[middle] <= offset) low = middle + 1;
  else high = middle;
 }
 return Math.max(0, low - 1);
}

function buildLineStarts(markdown: string): number[] {
 const starts = [0];
 for (let index = 0; index < markdown.length; index++) {
  if (markdown.charCodeAt(index) === 10) starts.push(index + 1);
 }
 return starts;
}

function readLine(markdown: string, offset: number, limit: number): { text: string; next: number } {
 const newline = markdown.indexOf("\n", offset);
 const end = newline === -1 || newline >= limit ? limit : newline;
 const text = markdown.slice(offset, end).replace(/\r$/, "");
 return { text, next: end < limit && newline !== -1 ? newline + 1 : limit };
}

interface RecordMarker {
	text: string;
	id: string;
	index: number;
}

function findRecordMarkers(markdown: string): RecordMarker[] {
	const markers: RecordMarker[] = [];
	const fenceOpening = /^ {0,3}(`{3,}|~{3,})(.*)$/;
	let fenceCharacter: "`" | "~" | null = null;
	let fenceLength = 0;
	let offset = 0;

	while (offset < markdown.length) {
		const line = readLine(markdown, offset, markdown.length);
		if (fenceCharacter) {
			const closingFence = new RegExp(`^ {0,3}${fenceCharacter}{${fenceLength},}[ \\t]*$`);
			if (closingFence.test(line.text)) {
				fenceCharacter = null;
				fenceLength = 0;
			}
		} else {
			const opening = fenceOpening.exec(line.text);
			if (opening && !(opening[1][0] === "`" && opening[2].includes("`"))) {
				fenceCharacter = opening[1][0] as "`" | "~";
				fenceLength = opening[1].length;
			} else {
				const marker = RECORD_MARKER_LINE.exec(line.text);
				if (marker) markers.push({ text: marker[0], id: marker[1], index: offset });
			}
		}
		if (line.next <= offset) break;
		offset = line.next;
	}

	return markers;
}

function plainText(markdown: string): string {
 return markdown
  .replace(/```[\s\S]*?```/g, " 代码块 ")
  .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
  .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
  .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
  .replace(/\[\[([^\]]+)\]\]/g, "$1")
  .replace(/<[^>]*>/g, " ")
  .replace(/[`*_~>#]/g, " ")
  .replace(/[|]/g, " ")
  .replace(/\s+/g, " ")
  .trim();
}

function textFields(content: string): { title: string; summary: string } {
 const lines = content.split(/\r?\n/);
 let firstLine = -1;
 for (let index = 0; index < lines.length; index++) {
  if (lines[index].trim()) { firstLine = index; break; }
 }
 if (firstLine < 0) return { title: "空记录", summary: "" };

 const heading = /^#{1,6}\s+(.+)$/.exec(lines[firstLine].trim());
 const sourceTitle = heading?.[1] ?? lines[firstLine].replace(/^\s*(?:[-*+]\s+|\d+[.)]\s+|>\s*)/, "");
 const title = plainText(sourceTitle).slice(0, 80) || "无标题记录";
 const remainder = heading ? lines.slice(firstLine + 1).join("\n") : lines.slice(firstLine + 1).join("\n");
 const summarySource = (remainder.trim() ? remainder : heading ? sourceTitle : content)
  .split(/\n\s*\n/)
  .map(paragraph => paragraph.trim())
  .find(Boolean) ?? "";
 return { title, summary: plainText(summarySource).slice(0, 180) };
}

export function parseHistoryFile(filePath: string, markdown: string): HistoryRecord[] {
 const markers = findRecordMarkers(markdown);
 if (markers.length === 0) return [];

 const lineStarts = buildLineStarts(markdown);
 const seen = new Set<string>();
 const records: HistoryRecord[] = [];
 for (let index = 0; index < markers.length; index++) {
  const marker = markers[index];
  const id = marker.id;
  if (seen.has(id.toLowerCase())) continue;
  seen.add(id.toLowerCase());
  const markerStart = marker.index;
  const markerEnd = markerStart + marker.text.length;
  const blockEnd = markers[index + 1]?.index ?? markdown.length;
  let cursor = markerEnd;
  let metadataTimestamp: number | null = null;
  let headingTime: string | null = null;

  while (cursor < blockEnd) {
   const line = readLine(markdown, cursor, blockEnd);
   const trimmed = line.text.trim();
   if (!trimmed) { cursor = line.next; continue; }
   const metadata = TIME_METADATA.exec(trimmed);
   if (metadata) {
    const parsed = Date.parse(metadata[1]);
    if (Number.isFinite(parsed)) metadataTimestamp = parsed;
    cursor = line.next;
    continue;
   }
   const timeHeading = TIME_HEADING.exec(trimmed);
   if (timeHeading) {
    headingTime = timeHeading[1];
    cursor = line.next;
    while (cursor < blockEnd) {
     const blank = readLine(markdown, cursor, blockEnd);
     if (blank.text.trim()) break;
     cursor = blank.next;
    }
   }
   break;
  }

  const contentStartOffset = cursor;
  const content = markdown.slice(contentStartOffset, blockEnd).trimEnd();
  const { title, summary } = textFields(content);
  const fromPath = dateFromPath(filePath, id);
  let timestamp = metadataTimestamp;
  let dateKey = metadataTimestamp === null ? fromPath.dateKey : localDateKey(new Date(metadataTimestamp));
  let timeLabel = headingTime ?? fromPath.time;
  if (timestamp === null && dateKey && timeLabel) timestamp = localTimestamp(dateKey, timeLabel);
  if (timestamp !== null) {
   const date = new Date(timestamp);
   dateKey = localDateKey(date);
   timeLabel = headingTime ?? localTimeLabel(date);
  }
  const startLine = lineAtOffset(lineStarts, markerStart);
  const endOffset = blockEnd;
  records.push({
   id,
   content,
   title,
   summary,
   timestamp,
   dateKey,
   timeLabel,
   filePath,
   startOffset: markerStart,
   endOffset,
   contentStartOffset,
   startLine,
   endLine: Math.max(startLine, lineAtOffset(lineStarts, Math.max(markerStart, endOffset - 1))),
   contentLine: lineAtOffset(lineStarts, contentStartOffset),
   recordType: null,
   project: null,
   searchText: `${title}\n${content}\n${filePath}`.toLocaleLowerCase(),
  });
 }
 return records;
}
