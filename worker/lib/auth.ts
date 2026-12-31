/// <reference types="@cloudflare/workers-types" />

export interface Env {
  DB: D1Database;
  FILES?: R2Bucket;
  SESSION_SECRET: string;
  ADMIN_SETUP_TOKEN: string;
  APP_NAME?: string;
  TIMEZONE?: string;
}

export function json(data: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

export function parseCookies(req: Request): Record<string, string> {
  const out: Record<string, string> = {};
  const h = req.headers.get("cookie");
  if (!h) return out;
  for (const part of h.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    out[decodeURIComponent(part.slice(0, i).trim())] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function b64encode(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}
function b64decode(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: 100000 },
    key,
    256,
  );
  return `pbkdf2$100000$${b64encode(salt.buffer as ArrayBuffer)}$${b64encode(bits)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = Number(parts[1]);
  const salt = b64decode(parts[2]);
  const expected = parts[3];
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    key,
    256,
  );
  return b64encode(bits) === expected;
}

export async function sha256hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function newId(prefix = ""): string {
  return prefix + crypto.randomUUID().replace(/-/g, "").slice(0, 16);
}

const COOKIE_BASE = "HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000";
export function sessionCookie(token: string, secure: boolean): string {
  return `la_session=${encodeURIComponent(token)}; ${COOKIE_BASE}${secure ? "; Secure" : ""}`;
}
export function clearSessionCookie(secure: boolean): string {
  return `la_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secure ? "; Secure" : ""}`;
}
export function isSecureReq(req: Request): boolean {
  return new URL(req.url).protocol === "https:";
}

export interface Session {
  id: string;
  csrf_token: string;
}

export async function getSession(env: Env, req: Request): Promise<Session | null> {
  const token = parseCookies(req)["la_session"];
  if (!token) return null;
  const tokenHash = await sha256hex(token + "|" + env.SESSION_SECRET);
  const row = await env.DB.prepare(
    "SELECT id, csrf_token FROM sessions WHERE token_hash=? AND expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')",
  )
    .bind(tokenHash)
    .first<{ id: string; csrf_token: string }>();
  return row ? { id: row.id, csrf_token: row.csrf_token } : null;
}

/** CSRF：所有會改變資料的請求需帶 X-CSRF-Token 與 session 一致（登入/setup 除外） */
export function checkCsrf(req: Request, session: Session | null): boolean {
  const m = req.method.toUpperCase();
  if (m === "GET" || m === "HEAD" || m === "OPTIONS") return true;
  if (!session) return false;
  return req.headers.get("x-csrf-token") === session.csrf_token;
}

/** 登入頻率限制：每 IP 10 分鐘內最多 10 次失敗，鎖 15 分鐘 */
export async function checkRateLimit(env: Env, ip: string): Promise<{ ok: boolean; retryAfter?: number }> {
  const row = await env.DB.prepare("SELECT count, locked_until FROM login_attempts WHERE ip=?")
    .bind(ip)
    .first<{ count: number; locked_until: string | null }>();
  if (row?.locked_until && new Date(row.locked_until).getTime() > Date.now()) {
    return { ok: false, retryAfter: Math.ceil((new Date(row.locked_until).getTime() - Date.now()) / 1000) };
  }
  return { ok: true };
}

export async function recordLoginFail(env: Env, ip: string): Promise<void> {
  const row = await env.DB.prepare("SELECT count FROM login_attempts WHERE ip=?").bind(ip).first<{ count: number }>();
  if (!row) {
    await env.DB.prepare("INSERT INTO login_attempts (ip, count) VALUES (?,1)").bind(ip).run();
    return;
  }
  const count = row.count + 1;
  if (count >= 10) {
    const locked = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    await env.DB.prepare("UPDATE login_attempts SET count=?, locked_until=? WHERE ip=?").bind(count, locked, ip).run();
  } else {
    await env.DB.prepare("UPDATE login_attempts SET count=? WHERE ip=?").bind(count, ip).run();
  }
}

export async function clearLoginFail(env: Env, ip: string): Promise<void> {
  await env.DB.prepare("DELETE FROM login_attempts WHERE ip=?").bind(ip).run();
}
