// 前端 API client：所有私人 API 自動帶 CSRF token + cookie
import type { TemplateMeta } from "./templateMeta";
export type { TemplateMeta };
let csrfToken: string | null = null;

export function setCsrf(t: string | null) {
  csrfToken = t;
}
export function getCsrf() {
  return csrfToken;
}

async function req(path: string, init: RequestInit = {}) {
  const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
  if (csrfToken && init.method && init.method !== "GET") headers["x-csrf-token"] = csrfToken;
  const res = await fetch(path, { credentials: "include", ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `請求失敗 (${res.status})`);
  return data;
}

export const api = {
  health: () => req("/api/health"),
  templates: (): Promise<{ templates: TemplateMeta[] }> =>
    req("/api/templates"),
  me: (): Promise<{ loggedIn: boolean; csrfToken?: string }> => req("/api/auth/me"),
  login: async (username: string, password: string) => {
    const r = (await req("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password }),
    })) as { csrfToken: string };
    setCsrf(r.csrfToken);
    return r;
  },
  logout: () => req("/api/auth/logout", { method: "POST" }),
  setup: (username: string, password: string, setupToken: string) =>
    req("/api/auth/setup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password, setupToken }),
    }),
  journals: (): Promise<{ journals: JournalMeta[] }> => req("/api/journals"),
  trashed: (): Promise<{ journals: JournalMeta[] }> => req("/api/journals?deleted=1"),
  trashJournal: (id: string) => req(`/api/journals/${id}/trash`, { method: "POST" }),
  createJournal: (title: string, category: string, templateId: string, paper?: string): Promise<{ id: string }> =>
    req("/api/journals", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(paper ? { title, category, templateId, paper } : { title, category, templateId }),
    }),
  savePage: (journalId: string, pageIndex: number, recordDate: string | null, content: unknown) =>
    req(`/api/journals/${journalId}/pages`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pageIndex, recordDate, content }),
    }),
  journalDetail: (id: string): Promise<{ journal: JournalMeta & { cover_file_id: string | null }; pages: JournalPage[] }> =>
    req(`/api/journals/${id}`),
  updateJournal: (id: string, patch: { title?: string; is_favorite?: number; cover_file_id?: string | null }) =>
    req(`/api/journals/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    }),
  duplicateJournal: (id: string): Promise<{ id: string }> =>
    req(`/api/journals/${id}/duplicate`, { method: "POST" }),
  restoreJournal: (id: string) => req(`/api/journals/${id}/restore`, { method: "POST" }),
  deleteJournal: (id: string) => req(`/api/journals/${id}`, { method: "DELETE" }),
  files: (): Promise<{ files: FileMeta[] }> => req("/api/files"),
  uploadFile: async (file: File, kind: string): Promise<{ fileId: string }> => {
    const form = new FormData();
    form.append("file", file);
    form.append("kind", kind);
    const headers: Record<string, string> = {};
    if (csrfToken) headers["x-csrf-token"] = csrfToken;
    const res = await fetch("/api/files", { method: "POST", credentials: "include", headers, body: form });
    const data = (await res.json().catch(() => ({}))) as { error?: string; fileId?: string };
    if (!res.ok) throw new Error(data.error ?? `上傳失敗 (${res.status})`);
    return { fileId: data.fileId ?? "" };
  },
  calendar: (month: string): Promise<{ entries: CalEntry[] }> => req(`/api/calendar?month=${month}`),
  assets: (): Promise<{ categories: AssetCat[]; assets: Asset[] }> => req("/api/assets"),
  desktop: (): Promise<{ config: DeskConfig; notes: unknown[] }> => req("/api/desktop"),
  saveDesktop: (patch: { wallpaper: string; theme: string; icon_positions: Record<string, { x: number; y: number }> }) =>
    req("/api/desktop", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    }),
};

export interface JournalMeta {
  id: string;
  title: string;
  category: string;
  is_favorite: number;
  page_count: number;
  created_at: string;
  updated_at: string;
}
export interface JournalPage {
  id: string;
  journal_id: string;
  page_index: number;
  record_date: string | null;
  content_json: string;
}
export interface FileMeta {
  id: string;
  kind: string;
  mime: string;
  size: number;
  created_at: string;
}
export interface CalEntry {
  date: string;
  journal_id: string;
  title: string;
}
export interface AssetCat {
  id: string;
  name: string;
}
export interface Asset {
  id: string;
  name: string;
  category_id: string | null;
  builtin: number;
  is_favorite: number;
  file_id: string | null;
}
export interface DeskConfig {
  wallpaper: string;
  theme: string;
  icon_positions: string;
  widgets: string;
}
