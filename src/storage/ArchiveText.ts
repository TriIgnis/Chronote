export function archiveMarker(draftId: string): string {
 return `<!-- chronote:${draftId} -->`;
}
export function archiveTimestampMarker(timestamp: string): string | null {
 const milliseconds = Date.parse(timestamp);
 return Number.isFinite(milliseconds) ? `<!-- chronote-time:${new Date(milliseconds).toISOString()} -->` : null;
}
export function appendEntry(current: string, content: string, time: string, draftId: string, timestamp?: string): string {
 const marker = archiveMarker(draftId);
 if (current.includes(marker)) return current;
 const separator = current ? (current.endsWith("\n") ? "\n" : "\n\n") : "";
 const timestampLine = timestamp ? archiveTimestampMarker(timestamp) : null;
 return `${current}${separator}${marker}\n${timestampLine ? `${timestampLine}\n` : ""}## ${time}\n\n${content.trim()}\n`;
}
