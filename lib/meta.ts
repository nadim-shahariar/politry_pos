import { query } from "./db";
import { isValidIdentifier } from "./sql";

export type ColumnMeta = {
  name: string;
  dataType: string;
  nullable: boolean;
  identity: boolean;
  maxLength: number | null;
  precision: number | null;
  scale: number | null;
  isPrimaryKey: boolean;
};

export type TableMeta = {
  table: string;
  columns: ColumnMeta[];
  primaryKey: string[];
};

const cache = new Map<string, TableMeta>();

export async function getTableMeta(table: string): Promise<TableMeta> {
  if (!isValidIdentifier(table)) {
    throw new Error(`Invalid table name: ${table}`);
  }
  const key = table.toLowerCase();
  const cached = cache.get(key);
  if (cached) return cached;

  const cols = await query<{
    COLUMN_NAME: string;
    DATA_TYPE: string;
    IS_NULLABLE: string;
    CHARACTER_MAXIMUM_LENGTH: number | null;
    NUMERIC_PRECISION: number | null;
    NUMERIC_SCALE: number | null;
    IsIdentity: number;
  }>(
    `SELECT c.COLUMN_NAME, c.DATA_TYPE, c.IS_NULLABLE, c.CHARACTER_MAXIMUM_LENGTH,
            c.NUMERIC_PRECISION, c.NUMERIC_SCALE,
            COLUMNPROPERTY(OBJECT_ID('dbo.' + c.TABLE_NAME), c.COLUMN_NAME, 'IsIdentity') AS IsIdentity
     FROM INFORMATION_SCHEMA.COLUMNS c
     WHERE c.TABLE_NAME = @tbl
     ORDER BY c.ORDINAL_POSITION OPTION (MAX_GRANT_PERCENT = 1, MAXDOP 1)`,
    { tbl: table }
  );

  if (!cols.length) {
    throw new Error(`Unknown table: ${table}`);
  }

  const pkRows = await query<{ name: string }>(
    `SELECT c.name AS name
     FROM sys.indexes i
     JOIN sys.index_columns ic ON i.object_id = ic.object_id AND i.index_id = ic.index_id
     JOIN sys.columns c ON ic.object_id = c.object_id AND ic.column_id = c.column_id
     WHERE i.is_primary_key = 1 AND i.object_id = OBJECT_ID('dbo.' + @tbl)
       AND ic.key_ordinal > 0
     ORDER BY ic.key_ordinal OPTION (MAX_GRANT_PERCENT = 1, MAXDOP 1)`,
    { tbl: table }
  );
  const pkSet = new Set(pkRows.map((r) => r.name));

  const meta: TableMeta = {
    table,
    columns: cols.map((c) => ({
      name: c.COLUMN_NAME,
      dataType: c.DATA_TYPE,
      nullable: c.IS_NULLABLE === "YES",
      identity: Number(c.IsIdentity) === 1,
      maxLength: c.CHARACTER_MAXIMUM_LENGTH,
      precision: c.NUMERIC_PRECISION,
      scale: c.NUMERIC_SCALE,
      isPrimaryKey: pkSet.has(c.COLUMN_NAME),
    })),
    primaryKey: pkRows.map((r) => r.name),
  };

  cache.set(key, meta);
  return meta;
}

export async function listTables(): Promise<string[]> {
  const rows = await query<{ TABLE_NAME: string }>(
    `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
     WHERE TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME`
  );
  return rows.map((r) => r.TABLE_NAME);
}
