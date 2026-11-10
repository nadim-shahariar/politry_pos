export type LookupItem = { value: string | number; label: string };

export type ApiResult<T> =
  | ({ ok: true } & T)
  | { ok: false; error: string };

async function handle<T>(res: Response): Promise<ApiResult<T>> {
  let json: unknown;
  try { json = await res.json(); }
  catch { return { ok: false, error: res.status === 404
    ? "The server endpoint was not found (HTTP 404). Restart the server with the latest build, then reload this page."
    : `Invalid server response (HTTP ${res.status}).` }; }
  if (!json || typeof json !== "object" || !("ok" in json) || typeof json.ok !== "boolean") {
    return { ok: false, error: "Invalid server response." };
  }
  if (res.ok === false || !json.ok) {
    return { ok: false, error: "error" in json && typeof json.error === "string" ? json.error : `HTTP ${res.status}` };
  }
  return json as ApiResult<T>;
}

async function requestJson<T>(url: string, init: RequestInit, timeoutMs: number, timeoutMessage: string): Promise<ApiResult<T>> {
  const controller = new AbortController();
  const upstream = init.signal;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abortListener: (() => void) | undefined;
  const deadline = new Promise<ApiResult<T>>((resolve) => {
    abortListener = () => { resolve({ ok: false, error: "Request cancelled." }); controller.abort(); };
    if (upstream?.aborted) abortListener();
    else upstream?.addEventListener("abort", abortListener, { once: true });
    timer = setTimeout(() => { resolve({ ok: false, error: timeoutMessage }); controller.abort(); }, timeoutMs);
  });
  try {
    if (controller.signal.aborted) return { ok: false, error: "Request cancelled." };
    const operation = (async () => handle<T>(await fetch(url, { ...init, signal: controller.signal })))();
    return await Promise.race([operation, deadline]);
  } catch {
    return { ok: false, error: init.method && init.method !== "GET"
      ? "Connection interrupted. Check whether the record was saved before trying again."
      : "Unable to reach the server. Check the connection and retry." };
  } finally {
    clearTimeout(timer);
    if (abortListener) upstream?.removeEventListener("abort", abortListener);
  }
}

export async function apiGet<T>(url: string, signal?: AbortSignal): Promise<ApiResult<T>> {
  return requestJson<T>(url, { cache: "no-store", signal }, 30000, "The request timed out after 30 seconds. Check the connection and retry.");
}

// Share identical in-flight writes across every entry screen and shortcut.
// Remove completed requests so intentional later edits and retries still work.
const pendingWrites = new Map<string, Promise<unknown>>();
export function apiSend<T>(url: string, method: "POST" | "PUT" | "DELETE", body?: unknown): Promise<ApiResult<T>> {
  const serialized = body === undefined ? undefined : JSON.stringify(body);
  const key = JSON.stringify([method, url, serialized]);
  const pending = pendingWrites.get(key);
  if (pending) return pending as Promise<ApiResult<T>>;
  const operation = requestJson<T>(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: serialized,
  }, 180000, "The save request timed out. Check whether the record was saved before trying again.")
    .finally(() => { pendingWrites.delete(key); });
  pendingWrites.set(key, operation);
  return operation;
}

const lookupCache = new Map<string, LookupItem[]>();
const pendingLookups = new Map<string, Promise<LookupItem[]>>();
const lookupVersions = new Map<string, number>();
const lookupListeners = new Set<(kinds: readonly string[]) => void>();

export function subscribeLookupUpdates(listener: (kinds: readonly string[]) => void): () => void {
  lookupListeners.add(listener);
  return () => { lookupListeners.delete(listener); };
}

export function invalidateLookups(...kinds: string[]): void {
  for (const kind of kinds) {
    lookupCache.delete(kind);
    pendingLookups.delete(kind);
    lookupVersions.set(kind, (lookupVersions.get(kind) ?? 0) + 1);
  }
  for (const listener of lookupListeners) listener(kinds);
}


export async function fetchLookup(kind: string, throwOnError = false): Promise<LookupItem[]> {
  if (lookupCache.has(kind)) return lookupCache.get(kind)!;
  let pending = pendingLookups.get(kind);
  if (!pending) {
    const version = lookupVersions.get(kind) ?? 0;
    pending = (async () => {
      const res = await requestJson<{ items: LookupItem[] }>(
        `/api/lookups?kind=${encodeURIComponent(kind)}`, { cache: "no-store" }, 15000,
        "Options could not be loaded within 15 seconds. Check the database connection and retry."
      );
      if (!res.ok) throw new Error(res.error);
      if (res.items.length && (lookupVersions.get(kind) ?? 0) === version) lookupCache.set(kind, res.items);
      return res.items;
    })();
    pendingLookups.set(kind, pending);
  }
  try {
    return await pending;
  } catch (error) {
    if (throwOnError) throw error;
    return [];
  } finally {
    if (pendingLookups.get(kind) === pending) pendingLookups.delete(kind);
  }
}

export function formatCell(value: unknown, format?: string): string {
  if (value === null || value === undefined) return "";
  if (format === "money") {
    const n = Number(value);
    return Number.isFinite(n)
      ? n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : String(value);
  }
  if (format === "date") {
    const d = new Date(String(value));
    return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString("en-GB");
  }
  if (format === "number") {
    const n = Number(value);
    return Number.isFinite(n) ? String(n) : String(value);
  }
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}
