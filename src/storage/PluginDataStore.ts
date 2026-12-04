export function migratePluginData(saved: Record<string, unknown> | null): Record<string, unknown> {
 if (saved != null && (typeof saved !== "object" || Array.isArray(saved))) {
  throw new Error("Chronote 插件数据无效，请先备份插件数据。");
 }
 const data = saved ?? {};
 if (typeof data.schemaVersion === "number" && data.schemaVersion > 1) {
  throw new Error("Chronote 数据版本过新，请更新插件后再打开。");
 }
 const draft = data.draft;
 if (draft && typeof draft === "object" && "schemaVersion" in draft && typeof (draft as { schemaVersion: unknown }).schemaVersion === "number" && (draft as { schemaVersion: number }).schemaVersion > 1) {
  throw new Error("Chronote 草稿版本过新，请更新插件后再打开。");
 }
 if (draft != null) {
  if (typeof draft !== "object" || Array.isArray(draft)) throw new Error("Chronote 草稿数据无效，请先备份插件数据。");
  const record = draft as Record<string, unknown>;
  if (record.schemaVersion !== 1 || typeof record.draftId !== "string" || typeof record.content !== "string" || typeof record.createdAt !== "string" || typeof record.updatedAt !== "string" || !["daily", "note", "new"].includes(String(record.targetMode)) || typeof record.targetPath !== "string" || (record.archivePath !== undefined && (typeof record.archivePath !== "string" || typeof record.archiveTime !== "string")) || (record.archiveTimestamp !== undefined && typeof record.archiveTimestamp !== "string")) {
   throw new Error("Chronote 草稿数据无效，请先备份插件数据。");
  }
 }
 return { ...data, schemaVersion: 1 };
}

/** Serializes updates to Obsidian's shared plugin data file. */
export class PluginDataStore {
 private pending: Promise<void> = Promise.resolve();
 private data: Record<string, unknown>;
 constructor(initial: Record<string, unknown>, private write: (data: Record<string, unknown>) => Promise<void>) {
  this.data = { ...initial };
 }
 get(key: string): unknown { return this.data[key]; }
 update(patch: Record<string, unknown>): Promise<void> {
  const operation = this.pending.then(async () => {
   const next = { ...this.data, ...patch };
   await this.write(next);
   this.data = next;
  });
  this.pending = operation.catch(() => {});
  return operation;
 }
}
