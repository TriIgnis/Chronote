export function archiveMarker(draftId: string): string {
 return `<!-- chronote:${draftId} -->`;
}
export function appendEntry(current: string, content: string, time: string, draftId: string): string {
 const marker = archiveMarker(draftId);
 if (current.includes(marker)) return current;
 const separator = current ? (current.endsWith("\n") ? "\n" : "\n\n") : "";
 return `${current}${separator}${marker}\n## ${time}\n\n${content.trim()}\n`;
}
