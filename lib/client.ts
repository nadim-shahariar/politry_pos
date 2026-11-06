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

export async function apiGet<T>(url: string): Promise<ApiResult<T>> {
  const res = await fetch(url, { cache: "no-store" });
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

export async function fetchLookup(kind: string): Promise<LookupItem[]> {
  if (lookupCache.has(kind)) return lookupCache.get(kind)!;
  const res = await apiGet<{ items: LookupItem[] }>(`/api/lookups?kind=${encodeURIComponent(kind)}`);
  if (res.ok) {
    lookupCache.set(kind, res.items);
    return res.items;
  }
  return [];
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
