import { App, TFile, TFolder, normalizePath } from "obsidian";
import { CaptureSettings } from "../core/types";
import { DraftRecord } from "./DraftStore";
import { appendEntry, archiveMarker } from "./ArchiveText";

function safePath(value: string, allowEmpty: boolean): string {
 const raw = value.trim().replace(/\\/g, "/");
 if (raw.startsWith("/")) throw new Error("请输入仓库内的相对路径。");
 const path = raw.replace(/\/+$/g, "");
 if ((!path && !allowEmpty) || path.split("/").some(part => part === "." || part === ".." || /[\x00-\x1f:*?"<>|]/.test(part))) {
  throw new Error("路径无效，请输入仓库内的相对路径。");
 }
 return path ? normalizePath(path) : "";
}

async function ensureFolder(app: App, path: string): Promise<void> {
 let current = "";
 for (const part of path.split("/").filter(Boolean)) {
  current = current ? `${current}/${part}` : part;
  const existing = app.vault.getAbstractFileByPath(current);
  if (existing && !(existing instanceof TFolder)) throw new Error(`路径不是文件夹：${current}`);
  if (!existing) {
   try { await app.vault.createFolder(current); }
   catch (error) { if (!(app.vault.getAbstractFileByPath(current) instanceof TFolder)) throw error; }
  }
 }
}

export function localParts(date: Date) {
 const pad = (n: number) => String(n).padStart(2, "0");
 return { day: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
  time: `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` };
}

export function archivePath(settings: CaptureSettings, draft: DraftRecord, day: string, time: string): string {
 if (settings.captureMode === "note") {
  let path = safePath(settings.targetNote, false);
  if (!path.toLowerCase().endsWith(".md")) path += ".md";
  return path;
 }
 const folder = safePath(settings.captureMode === "daily" ? settings.logFolder : settings.newNoteFolderPath, true);
 const name = settings.captureMode === "daily" ? `${day}.md` : `${day} ${time.replace(/:/g, "-")} ${draft.draftId}.md`;
 return folder ? `${folder}/${name}` : name;
}

export async function saveEntry(app: App, draft: DraftRecord): Promise<TFile> {
 const path = safePath(draft.archivePath!, false);
 const slash = path.lastIndexOf("/");
 if (slash >= 0) await ensureFolder(app, path.slice(0, slash));
 let file = app.vault.getAbstractFileByPath(path);
 if (file && !(file instanceof TFile)) throw new Error(`目标路径不是笔记：${path}`);
 if (!file) {
  try { return await app.vault.create(path, appendEntry("", draft.content, draft.archiveTime!, draft.draftId, draft.archiveTimestamp)); }
  catch (error) {
   file = app.vault.getAbstractFileByPath(path);
   if (!(file instanceof TFile)) throw error;
  }
 }
 if (!(file instanceof TFile)) throw new Error(`无法打开笔记：${path}`);
 if (draft.targetMode === "new" && !(await app.vault.read(file)).includes(archiveMarker(draft.draftId))) {
  throw new Error(`目标文件已存在：${path}`);
 }
 await app.vault.process(file, current => appendEntry(current, draft.content, draft.archiveTime!, draft.draftId, draft.archiveTimestamp));
 return file;
}
