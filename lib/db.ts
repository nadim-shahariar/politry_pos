import sql from "mssql";

const globalForDb = globalThis as unknown as {
  __chPool?: Promise<sql.ConnectionPool>;
};

function buildConfig(): sql.config {
  return {
    server: process.env.DB_SERVER || "localhost",
    port: Number(process.env.DB_PORT || 1433),
    user: process.env.DB_USER || "sa",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "MMALI",
    options: {
      encrypt: (process.env.DB_ENCRYPT ?? "true") === "true",
      trustServerCertificate: (process.env.DB_TRUST_CERT ?? "true") === "true",
      enableArithAbort: true,
    },
    pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
    requestTimeout: Number(process.env.DB_REQUEST_TIMEOUT || 300000),
    connectionTimeout: 30000,
  };
}

export function getPool(): Promise<sql.ConnectionPool> {
  if (!globalForDb.__chPool) {
    const pool = new sql.ConnectionPool(buildConfig());
    globalForDb.__chPool = pool.connect().catch((err) => {
      globalForDb.__chPool = undefined;
      throw err;
    });
  }
  return globalForDb.__chPool;
}

export type Row = Record<string, unknown>;

export async function query<T extends Row = Row>(
  text: string,
  params?: Record<string, unknown>
): Promise<T[]> {
  const pool = await getPool();
  const request = pool.request();
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      request.input(key, value as never);
    }
  }
  const result = await request.query(text);
  return (result.recordset ?? []) as T[];
}

export async function queryOne<T extends Row = Row>(
  text: string,
  params?: Record<string, unknown>
): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows.length ? rows[0] : null;
}

export async function execute(
  text: string,
  params?: Record<string, unknown>
): Promise<{ rowsAffected: number[]; recordset?: Row[]; recordsets?: Row[][] }> {
  const pool = await getPool();
  const request = pool.request();
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      request.input(key, value as never);
    }
  }
  const result = await request.query(text);
  return {
    rowsAffected: result.rowsAffected ?? [],
    recordset: result.recordset as Row[] | undefined,
    recordsets: result.recordsets as Row[][] | undefined,
  };
}
