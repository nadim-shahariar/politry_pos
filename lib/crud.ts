import { execute, query, type Row } from "./db";
import { getTableMeta, type ColumnMeta, type TableMeta } from "./meta";
import { ident, isValidIdentifier } from "./sql";

const DATE_TYPES = new Set(["date", "datetime", "datetime2", "smalldatetime", "datetimeoffset", "time"]);
const NUM_TYPES = new Set([
  "numeric",
  "decimal",
  "money",
  "smallmoney",
  "float",
  "real",
  "int",
  "bigint",
  "smallint",
  "tinyint",
]);

export function coerceValue(col: ColumnMeta, raw: unknown): unknown {
  if (raw === undefined || raw === null || raw === "") {
    return col.nullable ? null : undefined;
  }
  if (col.dataType === "bit") {
    if (typeof raw === "boolean") return raw;
    const s = String(raw).toLowerCase();
    return s === "true" || s === "1" || s === "yes";
  }
  if (DATE_TYPES.has(col.dataType)) {
    if (raw instanceof Date) return raw;
    const d = new Date(String(raw));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (NUM_TYPES.has(col.dataType)) {
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }
  return String(raw);
}

export type ListOptions = {
  dateFilter?: { column: string; date: string };
  search?: string;
  searchOn?: string[];
  orderBy?: string;
  orderDir?: "asc" | "desc";
  top?: number;
  offset?: number;
  filter?: { column: string; value: string | number };
};

// Resolve buyers from invoice headers only for the returned records.
async function withInvoiceCustomers(table: string, rows: Row[]): Promise<Row[]> {
  if (table !== "Sales_Invoice" || !rows.length) return rows;
  if (rows.length > 1000) {
    const result: Row[] = [];
    for (let offset = 0; offset < rows.length; offset += 1000) {
      result.push(...await withInvoiceCustomers(table, rows.slice(offset, offset + 1000)));
    }
    return result;
  }
  const params = Object.fromEntries(rows.map((row, index) => [`buyerInvoice${index}`, row.S_Inv_ID]));
  const buyers = await query<{ invoiceId: string; customerId: number; customerName: string | null }>(`
    SELECT D.S_Inv_ID AS invoiceId, D.Acc_Cus_ID AS customerId,
      A.First_Lvl AS customerName
    FROM Sales_Invoice D
    LEFT JOIN Acc_Head A ON A.Acc_Head_ID = D.Acc_Cus_ID
    WHERE D.S_Inv_ID IN (${Object.keys(params).map((key) => `@${key}`).join(", ")})
    ORDER BY invoiceId, customerId`, params);
  const names = new Map<string, Set<string>>();
  for (const buyer of buyers) {
    const key = String(buyer.invoiceId);
    if (!names.has(key)) names.set(key, new Set());
    names.get(key)!.add(buyer.customerName?.trim() || String(buyer.customerId));
  }
  return rows.map((row) => ({ ...row, CustomerNames: [...(names.get(String(row.S_Inv_ID)) ?? [])].join(", ") }));
}

export async function listRows(
  table: string,
  opts: ListOptions = {}
): Promise<Row[]> {
  const meta = await getTableMeta(table);
  const colList = meta.columns.map((c) => ident(c.name)).join(", ");

  const whereParts: string[] = [];
  const params: Record<string, unknown> = {};

  if (opts.filter) {
    if (!isValidIdentifier(opts.filter.column)) throw new Error("Invalid filter column");
    whereParts.push(`${ident(opts.filter.column)} = @fval`);
    params.fval = opts.filter.value;
  }

  if (opts.dateFilter) {
    const { column, date } = opts.dateFilter;
    const metaColumn = meta.columns.find((item) => item.name === column);
    if (!metaColumn || !DATE_TYPES.has(metaColumn.dataType) || metaColumn.dataType === "time") throw new Error("Invalid date column.");
    const start = new Date(`${date}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== date) throw new Error("Select a valid search date.");
    params.dateFrom = start;
    params.dateTo = new Date(start.getTime() + 86400000);
    whereParts.push(`${ident(column)} >= @dateFrom AND ${ident(column)} < @dateTo`);
  }

  if (opts.search?.trim()) {
    const exactKey = table === "Sales_Invoice" ? "S_Inv_ID" : table === "Credit_Voucher_Cash" ? "CC_Voucher_ID" : null;
    if (exactKey && /^(?:SI\d{2}-\d{2}-\d+|CC(?:\d{2}-\d{2}-)?\d+)$/i.test(opts.search.trim())) {
      // Resolve complete document numbers through the PK before scanning historical text/details.
      const exact = await query(`SELECT ${colList} FROM ${ident(table)} WHERE ${[...whereParts,
        `${ident(exactKey)} = CONVERT(varchar(100), @exactNumber)`].join(" AND ")}`,
      { ...params, exactNumber: opts.search.trim() });
      // A complete number is an exact lookup, including when it does not exist.
      // Falling through here scanned every historical field for missing/deleted invoices.
      return withInvoiceCustomers(table, exact.slice(opts.offset ?? 0, (opts.offset ?? 0) + (opts.top ?? 500)));
    }
    // Search actual metadata columns, including IDs, amounts and ISO dates.
    const searchable = meta.columns.filter((column) =>
      !["image", "binary", "varbinary", "timestamp", "rowversion", "geography", "geometry", "hierarchyid"].includes(column.dataType)
    );
    const requested = opts.searchOn?.length ? new Set(opts.searchOn.map((name) => name.toLowerCase())) : null;
    const cols = searchable.filter((column) => !requested || requested.has(column.name.toLowerCase()));
    params.q = `%${opts.search.trim().replace(/[~%_\[]/g, "~$&")}%`;
    const matches = cols.map((column) =>
      `CONVERT(nvarchar(max), ${ident(table)}.${ident(column.name)}, 23) LIKE @q ESCAPE '~'`
    );
    const documentKey = table === "Sales_Invoice" ? "S_Inv_ID" : table === "Credit_Voucher_Cash" ? "CC_Voucher_ID" : null;
    const relatedSearches: string[] = [];
    // Documents store account codes; users also need to find them by account name.
    const accountColumns = cols.filter((column) => /^Acc_.*_ID$/i.test(column.name) && column.name !== "Acc_Type_ID");
    if (accountColumns.length) {
      const names = ["First_Lvl", "Second_Lvl", "Third_Lvl", "Forth_Lvl", "Fifth_Lvl"];
      for (const column of accountColumns) {
        const predicate = `${ident(table)}.${ident(column.name)} IN (SELECT [SearchAccount].[Acc_Head_ID] FROM [Acc_Head] AS [SearchAccount]
          WHERE ${names.map((name) => `[SearchAccount].${ident(name)} LIKE @q ESCAPE '~'`).join(" OR ")})`;
        if (documentKey) relatedSearches.push(`SELECT ${ident(documentKey)} FROM ${ident(table)} WHERE ${predicate}`);
        else matches.push(predicate);
      }
    }
    if (table === "Credit_Voucher_Cash") {
      relatedSearches.push(`SELECT [SearchDetail].[CC_Voucher_ID] FROM [Credit_Voucher_Cash_Detail] AS [SearchDetail]
        WHERE (
          CONVERT(nvarchar(max), [SearchDetail].[Acc_Cr_ID]) LIKE @q ESCAPE '~' OR
          CONVERT(nvarchar(max), [SearchDetail].[Amount]) LIKE @q ESCAPE '~' OR
          [SearchDetail].[Particulars] LIKE @q ESCAPE '~')
        UNION SELECT [SearchDetail].[CC_Voucher_ID] FROM [Credit_Voucher_Cash_Detail] AS [SearchDetail]
        WHERE [SearchDetail].[Acc_Cr_ID] IN (SELECT [CreditAccount].[Acc_Head_ID] FROM [Acc_Head] AS [CreditAccount] WHERE
          ${["First_Lvl", "Second_Lvl", "Third_Lvl", "Forth_Lvl", "Fifth_Lvl"].map((name) => `[CreditAccount].${ident(name)} LIKE @q ESCAPE '~'`).join(" OR ")}
        )`);
    }
    if (table === "Sales_Invoice" && !requested) {
      relatedSearches.push(`SELECT [SearchDetail].[S_Inv_ID] FROM [Sales_Invoice_detail] AS [SearchDetail]
        WHERE (
          CONVERT(nvarchar(max), [SearchDetail].[Qty]) LIKE @q ESCAPE '~' OR
          CONVERT(nvarchar(max), [SearchDetail].[Sales_Price]) LIKE @q ESCAPE '~' OR
          CONVERT(nvarchar(max), [SearchDetail].[Descs]) LIKE @q ESCAPE '~')
        UNION SELECT [SearchDetail].[S_Inv_ID] FROM [Sales_Invoice_detail] AS [SearchDetail]
        WHERE [SearchDetail].[Acc_Item_Sales_ID] IN (SELECT [GoodsAccount].[Acc_Head_ID] FROM [Acc_Head] AS [GoodsAccount] WHERE
          ${["First_Lvl", "Second_Lvl", "Third_Lvl", "Forth_Lvl", "Fifth_Lvl"].map((name) => `[GoodsAccount].${ident(name)} LIKE @q ESCAPE '~'`).join(" OR ")}
        )`);
    }
    if (documentKey) {
      // UNION searches each source once; OR-ed correlated subqueries caused repeated detail scans.
      const sources = [
        ...(matches.length ? [`SELECT ${ident(documentKey)} FROM ${ident(table)} WHERE (${matches.join(" OR ")})`] : []),
        ...relatedSearches,
      ];
      whereParts.push(sources.length ? `${ident(table)}.${ident(documentKey)} IN (${sources.join(" UNION ")})` : "1 = 0");
    } else whereParts.push(matches.length ? `(${matches.join(" OR ")})` : "1 = 0");
  }

  const where = whereParts.length ? `WHERE ${whereParts.join(" AND ")}` : "";
  const orderCol = opts.orderBy && isValidIdentifier(opts.orderBy) ? opts.orderBy : meta.primaryKey[0] ?? meta.columns[0].name;
  const dir = opts.orderDir === "desc" ? "DESC" : "ASC";
  const top = Math.min(Math.max(opts.top ?? 500, 1), 5000);
  const offset = opts.offset ?? 0;

  const tieBreakers = meta.primaryKey.filter((column) => column !== orderCol).map((column) => `, ${ident(column)} ${dir}`).join("");
  const text = `SELECT ${colList} FROM ${ident(table)} ${where} ORDER BY ${ident(orderCol)} ${dir}${tieBreakers} OFFSET ${offset} ROWS FETCH NEXT ${top} ROWS ONLY OPTION (MAX_GRANT_PERCENT = 1, MAXDOP 1)`;
  return withInvoiceCustomers(table, await query(text, params));
}

export async function countRows(table: string): Promise<number> {
  const rows = await query<{ n: number }>(`SELECT COUNT(*) AS n FROM ${ident(table)}`);
  return Number(rows[0]?.n ?? 0);
}

export async function getRow(
  table: string,
  keys: Record<string, unknown>
): Promise<Row | null> {
  const meta = await getTableMeta(table);
  const { where, params } = buildKeyWhere(meta, keys);
  const cols = meta.columns.map((c) => ident(c.name)).join(", ");
  const rows = await query(
    `SELECT ${cols} FROM ${ident(table)} WHERE ${where}`,
    params
  );
  return rows.length ? rows[0] : null;
}

function buildKeyWhere(meta: TableMeta, keys: Record<string, unknown>) {
  const pk = meta.primaryKey.length ? meta.primaryKey : [meta.columns[0].name];
  const parts: string[] = [];
  const params: Record<string, unknown> = {};
  for (const k of pk) {
    if (!(k in keys)) throw new Error(`Missing key column ${k}`);
    const col = meta.columns.find((c) => c.name.toLowerCase() === k.toLowerCase());
    parts.push(`${ident(k)} = @k_${k}`);
    params[`k_${k}`] = col ? coerceValue(col, keys[k]) : keys[k];
  }
  return { where: parts.join(" AND "), params, pk };
}

/**
 * Builds a SELECT that returns the row identified by `keys`, falling back to
 * SCOPE_IDENTITY() when the table has an identity column. Used instead of an
 * OUTPUT clause, which SQL Server forbids on tables that have enabled triggers.
 */
function selectRowSql(
  meta: TableMeta,
  keys: Record<string, unknown>
): { sql: string; params: Record<string, unknown>; hasSelect: boolean } | null {
  const allCols = meta.columns.map((c) => ident(c.name)).join(", ");
  const pk = meta.primaryKey;
  if (pk.length && pk.every((k) => k in keys)) {
    const where = pk.map((k) => `${ident(k)} = @k_${k}`).join(" AND ");
    const params: Record<string, unknown> = {};
    for (const k of pk) {
      const col = meta.columns.find((c) => c.name.toLowerCase() === k.toLowerCase());
      params[`k_${k}`] = col ? coerceValue(col, keys[k]) : keys[k];
    }
    return {
      sql: `SELECT ${allCols} FROM ${ident(meta.table)} WHERE ${where}`,
      params,
      hasSelect: true,
    };
  }
  const idCol = meta.columns.find((c) => c.identity);
  if (idCol) {
    return {
      sql: `SELECT ${allCols} FROM ${ident(meta.table)} WHERE ${ident(idCol.name)} = SCOPE_IDENTITY()`,
      params: {},
      hasSelect: true,
    };
  }
  return null;
}

function lastRow(recordsets: Row[][] | undefined): Row | null {
  if (!recordsets) return null;
  for (let i = recordsets.length - 1; i >= 0; i--) {
    const set = recordsets[i];
    if (set && set.length) return set[0];
  }
  return null;
}

export async function insertRow(
  table: string,
  values: Record<string, unknown>
): Promise<Row | null> {
  const meta = await getTableMeta(table);
  const cols: string[] = [];
  const placeholders: string[] = [];
  const params: Record<string, unknown> = {};
  let i = 0;

  for (const col of meta.columns) {
    if (col.identity) continue;
    if (!(col.name in values)) continue;
    const v = coerceValue(col, values[col.name]);
    if (v === undefined) continue;
    const p = `v${i++}`;
    cols.push(ident(col.name));
    placeholders.push(`@${p}`);
    params[p] = v;
  }

  if (!cols.length) throw new Error("No values supplied");

  const insertSql = `INSERT INTO ${ident(table)} (${cols.join(", ")}) VALUES (${placeholders.join(", ")})`;
  const select = selectRowSql(meta, values);

  if (!select) {
    await execute(insertSql, params);
    return null;
  }

  const res = await execute(`${insertSql}; ${select.sql}`, { ...params, ...select.params });
  return lastRow(res.recordsets) ?? res.recordset?.[0] ?? null;
}

export async function updateRow(
  table: string,
  keys: Record<string, unknown>,
  values: Record<string, unknown>
): Promise<Row | null> {
  const meta = await getTableMeta(table);
  const sets: string[] = [];
  const params: Record<string, unknown> = {};
  let i = 0;

  for (const col of meta.columns) {
    if (col.identity) continue;
    if (!(col.name in values)) continue;
    const v = coerceValue(col, values[col.name]);
    if (v === undefined) continue;
    const p = `v${i++}`;
    sets.push(`${ident(col.name)} = @${p}`);
    params[p] = v;
  }
  if (!sets.length) throw new Error("No values supplied");

  const { where, params: keyParams } = buildKeyWhere(meta, keys);
  const updateSql = `UPDATE ${ident(table)} SET ${sets.join(", ")} WHERE ${where}`;
  const select = selectRowSql(meta, keys);

  if (!select) {
    await execute(updateSql, { ...params, ...keyParams });
    return null;
  }

  const res = await execute(`${updateSql}; ${select.sql}`, {
    ...params,
    ...keyParams,
    ...select.params,
  });
  return lastRow(res.recordsets) ?? res.recordset?.[0] ?? null;
}

export async function deleteRow(
  table: string,
  keys: Record<string, unknown>
): Promise<number> {
  const meta = await getTableMeta(table);
  const { where, params } = buildKeyWhere(meta, keys);
  const res = await execute(`DELETE FROM ${ident(table)} WHERE ${where}`, params);
  return res.rowsAffected?.[0] ?? 0;
}
