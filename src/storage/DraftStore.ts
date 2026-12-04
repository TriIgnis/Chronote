export interface DraftRecord {
 schemaVersion: 1;
 draftId: string;
 content: string;
 createdAt: string;
 updatedAt: string;
 targetMode: "daily" | "note" | "new";
 targetPath: string;
 archivePath?: string;
 archiveTime?: string;
 archiveTimestamp?: string;
}

export class DraftStore {
 current: DraftRecord | null;
 private timer: ReturnType<typeof setTimeout> | null = null;
 private dirty = false;
 onError: (error: unknown) => void = () => {};
 onSaving: () => void = () => {};
 onSaved: () => void = () => {};
 constructor(initial: DraftRecord | null, private write: (draft: DraftRecord | null) => Promise<void>) {
  this.current = initial;
 }
 edit(content: string, targetMode: DraftRecord["targetMode"], targetPath: string): void {
  const now = new Date().toISOString();
  const previous = this.current?.archivePath ? null : this.current;
  this.current = { schemaVersion: 1, draftId: previous?.draftId ?? crypto.randomUUID(),
   createdAt: previous?.createdAt ?? now, updatedAt: now, content, targetMode, targetPath };
  this.dirty = true;
  if (this.timer) clearTimeout(this.timer);
  this.timer = setTimeout(() => { this.timer = null; void this.flush().catch(this.onError); }, 700);
 }
 async flush(): Promise<void> {
  if (this.timer) { clearTimeout(this.timer); this.timer = null; }
  if (!this.dirty) return;
  const snapshot = this.current;
  this.onSaving();
  await this.write(snapshot);
  if (snapshot === this.current) { this.dirty = false; this.onSaved(); }
 }
 async prepareArchive(path: string, time: string, targetMode: DraftRecord["targetMode"], archiveTimestamp = new Date().toISOString()): Promise<DraftRecord> {
  if (!this.current) throw new Error("没有可归档的草稿");
  if (!this.current.archivePath) {
   this.current = { ...this.current, targetMode, archivePath: path, archiveTime: time, archiveTimestamp };
   this.dirty = true;
  }
  const snapshot = this.current;
  await this.flush();
  if (this.current !== snapshot) throw new Error("草稿已更改，请重新归档。");
  return snapshot;
 }
 async clearIfUnchanged(snapshot: DraftRecord): Promise<boolean> {
  if (this.current !== snapshot) return false;
  if (this.timer) { clearTimeout(this.timer); this.timer = null; }
  await this.write(null);
  if (this.current !== snapshot) {
   await this.write(this.current);
   return false;
  }
  this.current = null;
  this.dirty = false;
  return true;
 }
}
