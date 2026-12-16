import { api, ApiError } from '@gaf/auth';
import type { SchemeKey } from './workspaces';

/*
 * Files the client chose, kept in memory by name until the API has recorded their details. The forms keep only the
 * names (so they survive a re-render); the File itself is looked up here when it is uploaded.
 */
const chosen = new Map<string, File>();

export function rememberFile(file: File) { chosen.set(file.name, file); }

/**
 * Uploads the content of each document the API just recorded (it answers their ids and names). Answers the names that
 * could not be uploaded, so the screen can say so; the details stay recorded and staff can ask for the file again.
 */
export async function uploadDocuments(scheme: SchemeKey, documents: { id: string; name: string }[] = []): Promise<string[]> {
  const failed: string[] = [];
  for (const d of documents) {
    const file = chosen.get(d.name);
    if (!file) { failed.push(d.name); continue; }
    const body = new FormData();
    body.append('file', file, file.name);
    try {
      await api(`/portal/${scheme}/documents/${d.id}/content`, { method: 'PUT', body });
      chosen.delete(d.name);
    } catch (e) {
      failed.push(e instanceof ApiError ? `${d.name} (${e.message})` : d.name);
    }
  }
  return failed;
}
