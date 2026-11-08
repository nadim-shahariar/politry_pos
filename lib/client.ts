export type LookupItem = { value: string | number; label: string };

export type ApiResult<T> =
  | ({ ok: true } & T)
  | { ok: false; error: string };

async function handle<T>(res: Response): Promise<ApiResult<T>> {
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    return { ok: false, error: `HTTP ${res.status}` };
  }
  return json as ApiResult<T>;
}

export async function apiGet<T>(url: string, signal?: AbortSignal): Promise<ApiResult<T>> {
  const res = await fetch(url, { cache: "no-store", signal });
  return handle<T>(res);
}

export async function apiSend<T>(
  url: string,
  method: "POST" | "PUT" | "DELETE",
  body?: unknown
): Promise<ApiResult<T>> {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return handle<T>(res);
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
      const controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error("Options could not be loaded within 15 seconds. Check the database connection and retry."));
          controller.abort();
        }, 15000);
      });
      try {
        // Bound both the network request and reading its response body.
        const res = await Promise.race([
          apiGet<{ items: LookupItem[] }>(`/api/lookups?kind=${encodeURIComponent(kind)}`, controller.signal),
          timeout,
        ]);
        if (!res.ok) throw new Error(res.error);
        // An empty result may be temporary; let the user retry instead of caching it.
        if (res.items.length && (lookupVersions.get(kind) ?? 0) === version) lookupCache.set(kind, res.items);
        return res.items;
      } finally {
        clearTimeout(timer);
      }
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
