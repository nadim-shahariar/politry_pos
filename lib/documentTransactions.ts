import sql from "mssql";
import { isMeaningfulLine, validateDocumentLine, validateDocumentHeader } from "./entryValidation";
import { nextCashCreditNumber } from "./voucherNumber";
import { getPool } from "./db";
import { getTableMeta, type ColumnMeta, type TableMeta } from "./meta";
import { coerceValue } from "./crud";
import { ident } from "./sql";
import { getLineAmounts } from "./discounts";
import { TRANSACTIONS, type MasterDetailConfig } from "./screens/transactions";

export type DocumentInput = {
  mode: "new" | "edit";
  originalKey?: unknown;
  values: Record<string, unknown>;
  details: Record<string, unknown>[];
};

type Run = (text: string, params?: Record<string, unknown>) => Promise<sql.IResult<Record<string, unknown>>>;
const NUMERIC_TYPES = new Set(["numeric", "decimal", "money", "smallmoney", "float", "real", "int", "bigint", "smallint", "tinyint"]);
const DATE_TYPES = new Set(["date", "datetime", "datetime2", "smalldatetime", "datetimeoffset", "time"]);

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function documentConfig(key: string): MasterDetailConfig {
  if (!Object.prototype.hasOwnProperty.call(TRANSACTIONS, key)) throw new Error("Unknown document type.");
  return TRANSACTIONS[key];
}

function checkedValue(col: ColumnMeta, raw: unknown): unknown {
  if (raw !== null && raw !== undefined && raw !== "") {
    if (!["string", "number", "boolean"].includes(typeof raw) && !(raw instanceof Date)) {
      throw new Error(`Invalid value for ${col.name}.`);
    }
    if (NUMERIC_TYPES.has(col.dataType) &&
        ((typeof raw !== "number" && typeof raw !== "string") || !Number.isFinite(Number(raw)))) {
      throw new Error(`${col.name} must be a valid number.`);
    }
    if (DATE_TYPES.has(col.dataType) && Number.isNaN(new Date(String(raw)).getTime())) {
      throw new Error(`${col.name} must be a valid date.`);
    }
    if (typeof raw === "string" && col.maxLength !== null && col.maxLength > 0 && raw.length > col.maxLength) {
      throw new Error(`${col.name} must be at most ${col.maxLength} characters.`);
    }
  }
  return coerceValue(col, raw);
}

function primaryKey(meta: TableMeta, name: string, raw: unknown): unknown {
  const col = meta.columns.find((column) => column.name === name);
  if (!col) throw new Error("Document key column is not available.");
  if (raw === undefined || raw === null || String(raw).trim() === "") throw new Error("A document number is required.");
  const value = checkedValue(col, raw);
  if (value === null || value === undefined) throw new Error("A valid document number is required.");
  return value;
}

function preparedValues(meta: TableMeta, values: Record<string, unknown>): [string[], Record<string, unknown>] {
  const columns: string[] = [];
  const params: Record<string, unknown> = {};
  for (const col of meta.columns) {
    if (col.identity || !(col.name in values)) continue;
    const value = checkedValue(col, values[col.name]);
    if (value === undefined) continue;
    columns.push(col.name);
    params[`v${columns.length}`] = value;
  }
  if (!columns.length) throw new Error(`No values supplied for ${meta.table}.`);
  return [columns, params];
}

async function insert(run: Run, meta: TableMeta, values: Record<string, unknown>): Promise<void> {
  const [columns, params] = preparedValues(meta, values);
  await run(`INSERT INTO [dbo].${ident(meta.table)} (${columns.map(ident).join(", ")}) VALUES (${columns.map((_, index) => `@v${index + 1}`).join(", ")});`, params);
}

async function update(run: Run, meta: TableMeta, keyColumn: string, key: unknown, values: Record<string, unknown>): Promise<void> {
  const payload = { ...values };
  delete payload[keyColumn];
  const [columns, params] = preparedValues(meta, payload);
  await run(`UPDATE [dbo].${ident(meta.table)} SET ${columns.map((column, index) => `${ident(column)} = @v${index + 1}`).join(", ")} WHERE ${ident(keyColumn)} = @documentKey;`, { ...params, documentKey: key });
}

function serialLimit(col: ColumnMeta): number {
  if (col.dataType === "tinyint") return 255;
  if (col.dataType === "smallint") return 32767;
  if (col.dataType === "int") return 2147483647;
  return col.precision && col.precision < 16 ? 10 ** col.precision - 1 : Number.MAX_SAFE_INTEGER;
}

async function clearSalesPostings(run: Run, key: unknown): Promise<void> {
  // Legacy detail INSERT triggers append postings; deleting a detail does not
  // remove them. Rebuild this voucher's accounting and stock postings on edit.
  await run("DELETE FROM [dbo].[Ledger] WITH (TABLOCKX) WHERE [Voucher_ID] = @documentKey;", { documentKey: key });
  await run("DELETE FROM [dbo].[Store_Ledger] WITH (TABLOCKX) WHERE [Voucher_ID] = @documentKey;", { documentKey: key });
}

async function transaction<T>(callback: (run: Run) => Promise<T>): Promise<T> {
  const tx = new sql.Transaction(await getPool());
  let committed = false;
  try {
    await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    const run: Run = async (text, params = {}) => {
      const request = new sql.Request(tx);
      for (const [key, value] of Object.entries(params)) request.input(key, value as never);
      return request.query(text);
    };
    const result = await callback(run);
    await tx.commit();
    committed = true;
    return result;
  } catch (error) {
    if (!committed) { try { await tx.rollback(); } catch { /* SQL Server may already have rolled back. */ } }
    throw error;
  }
}

async function clearDocumentPostings(run: Run, config: MasterDetailConfig, key: unknown): Promise<void> {
  if (config.autoInvoiceNumber) await clearSalesPostings(run, key);
  else if (config.headerTable === "Credit_Voucher_Cash") {
    // The legacy cash detail triggers append entries and have no DELETE cleanup.
    await run("DELETE FROM [dbo].[Ledger] WITH (TABLOCKX) WHERE [Voucher_ID] = @documentKey;", { documentKey: key });
  }
}


/** Amount-only cash receipt edits can preserve both detail and ledger identities.
 * Refuse ambiguous or inconsistent legacy postings instead of guessing a mapping.
 * Unsupported cash edits are rejected rather than rebuilding existing postings.
 */
async function editCashAmounts(
  run: Run, headerMeta: TableMeta, detailMeta: TableMeta,
  key: unknown, values: Record<string, unknown>, details: Record<string, unknown>[],
): Promise<boolean> {
  const oldHeader = (await run("SELECT * FROM dbo.Credit_Voucher_Cash WITH (UPDLOCK,HOLDLOCK) WHERE CC_Voucher_ID=@documentKey;", { documentKey: key })).recordset[0];
  const oldLines = (await run("SELECT * FROM dbo.Credit_Voucher_Cash_Detail WITH (UPDLOCK,HOLDLOCK) WHERE CC_Voucher_ID=@documentKey ORDER BY Sr_No;", { documentKey: key })).recordset;
  const same = (a: unknown,b: unknown) => String(a ?? "") === String(b ?? "");
  const sameField = (meta: TableMeta, field: string, a: unknown,b: unknown) => {
    const col = meta.columns.find(c => c.name === field);
    if (b === undefined) return true; // omitted optional field is not an edit
    if (col && DATE_TYPES.has(col.dataType) && a != null && b != null && a !== "" && b !== "") {
      const oldDate = new Date(String(a)), newDate = new Date(String(b));
      if (typeof b === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b)) {
        return Number.isFinite(oldDate.getTime()) && oldDate.toISOString().slice(0,10) === b;
      }
      return oldDate.getTime() === newDate.getTime();
    }
    if (col?.dataType === "bit") {
      const bit = (v: unknown) => v === true || v === 1 || v === "1" || v === "true";
      return bit(a) === bit(b);
    }
    if (col && NUMERIC_TYPES.has(col.dataType) && a != null && b != null && a !== "" && b !== "") return Number(a) === Number(b);
    return same(a,b);
  };
  if (!oldHeader || oldLines.length !== details.length || details.some(line => line.Sr_No == null)) return false;
  if (Object.keys(values).some(field => field !== "Amount" && !sameField(headerMeta,field,oldHeader[field],values[field]))) return false;
  const oldById = new Map(oldLines.map(line => [String(line.Sr_No),line]));
  const seen = new Set<string>();
  for (const line of details) {
    const id = String(line.Sr_No);
    const old = oldById.get(id);
    if (!old || seen.has(id)) throw new Error("Invalid or duplicate cash receipt line ID. Reload the voucher.");
    seen.add(id);
    if (Object.keys(line).some(field => field !== "Amount" && field !== "Sr_No" && !sameField(detailMeta,field,old[field],line[field]))) return false;
  }
  const changed = details.filter(line => Number(line.Amount) !== Number(oldById.get(String(line.Sr_No))!.Amount));
  if (!changed.length) return true;
  // Do not assume that UPDATE triggers are harmless. This targeted path needs
  // a separate review if the deployed legacy database has any such triggers.
  const triggers = (await run(`SELECT T.name, T.parent_id, OBJECT_ID('dbo.Credit_Voucher_Cash_Detail') AS cashDetailId, OBJECT_DEFINITION(T.object_id) AS definition FROM sys.triggers T JOIN sys.trigger_events E ON E.object_id=T.object_id
    WHERE T.is_disabled=0 AND E.type_desc='UPDATE' AND T.parent_id IN
    (OBJECT_ID('dbo.Credit_Voucher_Cash'),OBJECT_ID('dbo.Credit_Voucher_Cash_Detail'),OBJECT_ID('dbo.Ledger'));`)).recordset;
  const triggerHandlesPosting = triggers.length === 1 &&
    triggers[0].name === "trgCreditVoucherCashUpdate" &&
    triggers[0].parent_id === triggers[0].cashDetailId &&
    String(triggers[0].definition ?? "").includes("chicken_house_cash_amount_v2");
  if (triggers.length && !triggerHandlesPosting) throw new Error("Apply the reviewed cash amount UPDATE trigger migration first; no changes were saved.");
  const postings = (await run("SELECT * FROM dbo.Ledger WITH (UPDLOCK,HOLDLOCK) WHERE Voucher_ID=@documentKey ORDER BY Ledger_ID;", { documentKey: key })).recordset;
  const cash = postings.filter(p => same(p.Acc_Head_ID,oldHeader.Acc_Dr_ID));
  const cents = (v: unknown) => Math.round(Number(v ?? 0)*100);
  const oldTotal = oldLines.reduce((n,line)=>n+cents(line.Amount),0);
  if (cash.length !== 1 || postings.length !== oldLines.length+1 ||
      cents(cash[0].CR)!==0 || cents(cash[0].DR)!==oldTotal || cents(oldHeader.Amount)!==oldTotal) {
    throw new Error("Unexpected cash voucher postings. No changes were saved.");
  }
  const mapped = new Map<string,Record<string,unknown>>();
  const used = new Set<string>();
  for (const old of oldLines) {
    const matches = postings.filter(p => !same(p.Acc_Head_ID,oldHeader.Acc_Dr_ID) && same(p.Acc_Head_ID,old.Acc_Cr_ID) &&
      cents(p.DR)===0 && cents(p.CR)===cents(old.Amount));
    // Identical receipts cannot safely be tied to a particular ledger identity.
    if (matches.length !== 1 || used.has(String(matches[0].Ledger_ID))) throw new Error("Ambiguous cash receipt postings; no changes were saved.");
    used.add(String(matches[0].Ledger_ID));
    mapped.set(String(old.Sr_No),matches[0]);
  }
  for (const line of changed) {
    const amount = Number(line.Amount);
    const posting = mapped.get(String(line.Sr_No))!;
    await run("UPDATE dbo.Credit_Voucher_Cash_Detail SET Amount=@amount WHERE CC_Voucher_ID=@documentKey AND Sr_No=@serial;", { documentKey:key,serial:line.Sr_No,amount });
    if (!triggerHandlesPosting) await run("UPDATE dbo.Ledger SET CR=@amount WHERE Voucher_ID=@documentKey AND Ledger_ID=@ledgerId;", { documentKey:key,ledgerId:posting.Ledger_ID,amount });
  }
  if (!triggerHandlesPosting) {
    await run("UPDATE dbo.Credit_Voucher_Cash SET Amount=@amount WHERE CC_Voucher_ID=@documentKey;", { documentKey:key,amount:values.Amount });
    await run("UPDATE dbo.Ledger SET DR=@amount WHERE Voucher_ID=@documentKey AND Ledger_ID=@ledgerId;", { documentKey:key,ledgerId:cash[0].Ledger_ID,amount:values.Amount });
  }
  const expected = new Map(details.map(line => [String(mapped.get(String(line.Sr_No))!.Ledger_ID), cents(line.Amount)]));
  const savedHeader = (await run("SELECT * FROM dbo.Credit_Voucher_Cash WHERE CC_Voucher_ID=@documentKey;", { documentKey:key })).recordset[0];
  const savedLines = (await run("SELECT * FROM dbo.Credit_Voucher_Cash_Detail WHERE CC_Voucher_ID=@documentKey ORDER BY Sr_No;", { documentKey:key })).recordset;
  const expectedLines = new Map(details.map(line => [String(line.Sr_No), cents(line.Amount)]));
  if (!savedHeader || cents(savedHeader.Amount)!==cents(values.Amount) || savedLines.length!==details.length ||
      savedLines.some(line=>expectedLines.get(String(line.Sr_No))!==cents(line.Amount))) {
    throw new Error("Cash source verification failed; changes rolled back.");
  }
  const after = (await run("SELECT * FROM dbo.Ledger WHERE Voucher_ID=@documentKey ORDER BY Ledger_ID;", { documentKey:key })).recordset;
  if (after.length!==postings.length || after.some((p,i)=>!same(p.Ledger_ID,postings[i].Ledger_ID) || !same(p.Acc_Head_ID,postings[i].Acc_Head_ID) ||
        (same(p.Ledger_ID,cash[0].Ledger_ID)
          ? cents(p.DR)!==cents(values.Amount) || cents(p.CR)!==0
          : cents(p.DR)!==0 || cents(p.CR)!==expected.get(String(p.Ledger_ID)))) ||
      after.reduce((n,p)=>n+cents(p.DR)-cents(p.CR),0)!==0) {
    throw new Error("Cash edit verification failed; changes rolled back.");
  }
  return true;
}

export async function saveDocument(configKey: string, input: unknown): Promise<{ row: Record<string, unknown>; key: unknown }> {
  const config = documentConfig(configKey);
  if (!record(input) || !record(input.values) || !Array.isArray(input.details) ||
      (input.mode !== "new" && input.mode !== "edit")) throw new Error("Invalid document data.");
  if (config.autoInvoiceNumber && input.mode === "new") throw new Error("Create sales invoices through the customer-lines invoice form.");
  if (input.details.length > 500) throw new Error("A document can contain at most 500 lines.");
  const [headerMeta, detailMeta] = await Promise.all([getTableMeta(config.headerTable), getTableMeta(config.detailTable)]);
  const autoNumber = config.headerTable === "Credit_Voucher_Cash" && input.mode === "new" && input.autoNumber === true;
  let key = primaryKey(headerMeta, config.headerPk, autoNumber ? "pending" : input.mode === "edit" ? input.originalKey : input.values[config.headerPk]);
  if (input.mode === "edit" && input.values[config.headerPk] !== undefined && String(input.values[config.headerPk]) !== String(key)) {
    throw new Error("The document number cannot be changed when editing.");
  }
  const values: Record<string, unknown> = {};
  for (const field of config.headerFields) {
    if (field.readOnly) continue;
    if (field.col in input.values) values[field.col] = input.values[field.col];
    else if (input.mode === "new" && field.defaultValue !== undefined) values[field.col] = field.defaultValue;
  }
  if (config.autoInvoiceNumber && input.mode === "edit") values.Acc_Cus_ID = input.values.Acc_Cus_ID;
  values[config.headerPk] = key;
  if (values[config.headerDateCol] === undefined || values[config.headerDateCol] === null || values[config.headerDateCol] === "") {
    throw new Error("A document date is required.");
  }
  validateDocumentHeader(config, values);
  const details: Record<string, unknown>[] = [];
  for (const [index, candidate] of input.details.entries()) {
    if (!record(candidate)) throw new Error(`Line ${index + 1} is invalid.`);
    const meaningful = isMeaningfulLine(config.detailFields, candidate);
    if (!meaningful) continue;
    const row: Record<string, unknown> = {};
    for (const field of config.detailFields) {
      if (config.autoInvoiceNumber && field.col === "Acc_Cus_ID") {
        if (candidate.Acc_Cus_ID != null && String(candidate.Acc_Cus_ID) !== String(input.values.Acc_Cus_ID)) throw new Error("All lines of an existing invoice must belong to its customer.");
        continue;
      }
      row[field.col] = candidate[field.col] ?? field.defaultValue;
    }
    if (config.autoInvoiceNumber) {
      row.Product_Discount = getLineAmounts(row.Qty, row.Sales_Price, row.Product_Discount).discount;
    }
    if (config.headerTable === "Credit_Voucher_Cash" && input.mode === "edit" && candidate.Sr_No != null) row.Sr_No = candidate.Sr_No;
    validateDocumentLine(config, row, index);
    details.push(row);
  }
  if (!details.length) throw new Error("Add at least one completed document line.");
  let total = 0;
  for (const row of details) {
    for (const col of detailMeta.columns) if (col.name in row) checkedValue(col, row[col.name]);
    const amount = config.amount;
    const lineTotal = config.autoInvoiceNumber
      ? getLineAmounts(row.Qty, row.Sales_Price, row.Product_Discount).net
      : amount?.qty && amount.rate
        ? Number(row[amount.qty] || 0) * Number(row[amount.rate] || 0)
        : amount ? Number(row[amount.total] || 0) : 0;
    if (!Number.isFinite(lineTotal)) throw new Error("Line amount must be a valid number.");
    total += lineTotal;
  }
  if (!Number.isFinite(total)) throw new Error("Document total exceeds the supported range.");
  const totalColumn = config.headerFields.find((field) => ["G_Total", "J_Total", "Amount"].includes(field.col))?.col;
  if (totalColumn) values[totalColumn] = total;
  preparedValues(headerMeta, values);
  return transaction(async (run) => {
    if (autoNumber) {
      const numbers = (await run("SELECT CC_Voucher_ID AS voucherNo FROM [dbo].[Credit_Voucher_Cash] WITH (TABLOCKX, HOLDLOCK) ORDER BY Voucher_Date DESC, CC_Voucher_ID DESC;")).recordset;
      key = primaryKey(headerMeta, config.headerPk, nextCashCreditNumber(numbers));
      values[config.headerPk] = key;
      preparedValues(headerMeta, values);
    }
    // These locks also protect allocation against ordinary table inserts.
    const existing = (await run(`SELECT ${ident(config.headerPk)} FROM [dbo].${ident(config.headerTable)} WITH (TABLOCKX, HOLDLOCK) WHERE ${ident(config.headerPk)} = @documentKey;`, { documentKey: key })).recordset;
    if (input.mode === "new" && existing.length) throw new Error("This document number already exists.");
    if (input.mode === "edit" && !existing.length) throw new Error("Document no longer exists. Reload the record list.");
    if (config.autoInvoiceNumber) {
      const account = Number(values.Acc_Cus_ID);
      if (!Number.isSafeInteger(account) || account <= 0) throw new Error("Select an Accounts Receivable customer.");
      const found = (await run("SELECT Acc_Head_ID FROM Acc_Head WHERE Acc_Head_ID = @account AND Acc_Type_ID = 15;", { account })).recordset;
      if (!found.length) throw new Error("Customer must be an Accounts Receivable account.");
    }
    if (config.headerTable === "Credit_Voucher_Cash") {
      for (const row of details) {
        const account = Number(row.Acc_Cr_ID);
        if (!Number.isSafeInteger(account) || account <= 0) throw new Error("Select an Accounts Receivable credit account.");
        const found = (await run("SELECT Acc_Head_ID FROM Acc_Head WHERE Acc_Head_ID = @account AND Acc_Type_ID = 15;", { account })).recordset;
        if (!found.length) throw new Error("Credit account must be an Accounts Receivable account.");
      }
    }
    if (input.mode === "edit" && config.headerTable === "Credit_Voucher_Cash") {
      if (!await editCashAmounts(run, headerMeta, detailMeta, key, values, details)) {
        throw new Error("This cash voucher edit cannot preserve its existing posting sequence. Reload the voucher; only existing line amount edits are currently supported. No changes were saved.");
      }
      const row = (await run("SELECT * FROM dbo.Credit_Voucher_Cash WHERE CC_Voucher_ID=@documentKey;", { documentKey:key })).recordset[0];
      if (!row) throw new Error("Document could not be saved.");
      return { row, key };
    }
    const serialColumn = detailMeta.columns.find((column) => column.name === (config.serialCol ?? "Sr_No") && !column.identity);
    let serial = 0;
    if (serialColumn) {
      const max = (await run(`SELECT ISNULL(MAX(${ident(serialColumn.name)}), 0) AS maxSerial FROM [dbo].${ident(config.detailTable)} WITH (TABLOCKX, HOLDLOCK);`)).recordset[0];
      serial = Number(max?.maxSerial ?? 0);
      if (!Number.isSafeInteger(serial) || !Number.isSafeInteger(serial + details.length) || serial + details.length > serialLimit(serialColumn)) {
        throw new Error("Document line number exceeds the supported range.");
      }
    } else {
      await run(`SELECT COUNT_BIG(*) AS n FROM [dbo].${ident(config.detailTable)} WITH (TABLOCKX, HOLDLOCK);`);
    }
    if (input.mode === "new") await insert(run, headerMeta, values);
    else await update(run, headerMeta, config.headerPk, key, values);
    await run(`DELETE FROM [dbo].${ident(config.detailTable)} WHERE ${ident(config.detailFk)} = @documentKey;`, { documentKey: key });
    await clearDocumentPostings(run, config, key);
    const ordered = config.initialDetailRow ? [...details].reverse() : details;
    for (const row of ordered) {
      await insert(run, detailMeta, {
        ...row, [config.detailFk]: key,
        ...(serialColumn ? { [serialColumn.name]: ++serial } : {}),
      });
    }
    const row = (await run(`SELECT * FROM [dbo].${ident(config.headerTable)} WHERE ${ident(config.headerPk)} = @documentKey;`, { documentKey: key })).recordset[0];
    if (!row) throw new Error("Document could not be saved.");
    return { row, key };
  });
}

export async function deleteDocument(configKey: string, keyValue: unknown): Promise<void> {
  const config = documentConfig(configKey);
  const headerMeta = await getTableMeta(config.headerTable);
  const key = primaryKey(headerMeta, config.headerPk, keyValue);
  await transaction(async (run) => {
    const rows = (await run(`SELECT ${ident(config.headerPk)} FROM [dbo].${ident(config.headerTable)} WITH (TABLOCKX, HOLDLOCK) WHERE ${ident(config.headerPk)} = @documentKey;`, { documentKey: key })).recordset;
    if (!rows.length) throw new Error("Document no longer exists.");
    await run(`SELECT COUNT_BIG(*) AS n FROM [dbo].${ident(config.detailTable)} WITH (TABLOCKX, HOLDLOCK);`);
    await run(`DELETE FROM [dbo].${ident(config.detailTable)} WHERE ${ident(config.detailFk)} = @documentKey;`, { documentKey: key });
    await clearDocumentPostings(run, config, key);
    await run(`DELETE FROM [dbo].${ident(config.headerTable)} WHERE ${ident(config.headerPk)} = @documentKey;`, { documentKey: key });
  });
}
