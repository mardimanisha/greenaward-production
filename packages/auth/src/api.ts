/**
 * Calls to the Green Award API (apps/api) from the console. Each request carries the person's Supabase access
 * token; the API checks it, the authenticator step, the staff account and the permission.
 * Set NEXT_PUBLIC_API_URL, e.g. http://localhost:4000 while developing.
 */
import { getSupabase } from './supabase';

const BASE = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/+$/, '');

export const apiConfigured = Boolean(BASE);

export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); this.name = 'ApiError'; }
}

export interface ApiRequest { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; signal?: AbortSignal }

const isForm = (b: unknown): b is FormData => typeof FormData !== 'undefined' && b instanceof FormData;

/** Sends a request to `/v1<path>`. Without a session it goes without a token (only open routes answer). */
export async function api<T>(path: string, req: ApiRequest = {}): Promise<T> {
  if (!BASE) throw new ApiError(0, 'The console is not connected to the API (NEXT_PUBLIC_API_URL).');
  const token = (await getSupabase()?.auth.getSession())?.data.session?.access_token;
  let res: Response;
  try {
    res = await fetch(`${BASE}/v1${path}`, {
      method: req.method ?? 'GET',
      // A file upload (FormData) goes as it is; the browser sets its own content type.
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(req.body !== undefined && !isForm(req.body) ? { 'Content-Type': 'application/json' } : {}) },
      body: req.body === undefined ? undefined : isForm(req.body) ? req.body : JSON.stringify(req.body),
      signal: req.signal,
    });
  } catch {
    throw new ApiError(0, 'We could not reach the Green Award service. Check your connection and try again.');
  }
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => null)) as { message?: string | string[] } | null;
  if (!res.ok) {
    const msg = Array.isArray(data?.message) ? data.message.join(' ') : data?.message;
    throw new ApiError(res.status, msg || `The request failed (${res.status}).`);
  }
  return data as T;
}

/** Downloads a file from `/v1<path>` with the sign-in token and saves it in the browser under its own name. */
export async function apiDownload(path: string, fallbackName = 'document'): Promise<void> {
  if (!BASE) throw new ApiError(0, 'The console is not connected to the API (NEXT_PUBLIC_API_URL).');
  const token = (await getSupabase()?.auth.getSession())?.data.session?.access_token;
  let res: Response;
  try { res = await fetch(`${BASE}/v1${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }); }
  catch { throw new ApiError(0, 'We could not reach the Green Award service. Check your connection and try again.'); }
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new ApiError(res.status, data?.message || `The download failed (${res.status}).`);
  }
  const star = /filename\*=UTF-8''([^;]+)/.exec(res.headers.get('Content-Disposition') ?? '');
  const name = star ? decodeURIComponent(star[1]!) : fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
