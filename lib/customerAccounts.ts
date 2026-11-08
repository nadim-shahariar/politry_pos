import sql from "mssql";
import { getPool } from "./db";
import { getTableMeta, type TableMeta } from "./meta";
import { coerceValue } from "./crud";
import { ident } from "./sql";
import { ACCOUNTS_RECEIVABLE_TYPE_ID } from "./accountTree";

const PROFILE_FIELDS = [
  "Name", "Address", "Phone1", "Phone2", "Phone3", "Fax", "Email",
  "Security_Deposit", "Collateral", "Credit_Limit", "Acc_Emp_ID",
] as const;

function customerValues(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Customer details are required.");
  const source = input as Record<string, unknown>;
  const values: Record<string, unknown> = {};
  for (const field of PROFILE_FIELDS) {
    if (field in source) values[field] = source[field];
  }
  values.Name = typeof source.Name === "string" ? source.Name.trim() : "";
  if (!values.Name) throw new Error("Customer name is required.");
  if ((typeof values.Acc_Emp_ID !== "number" && typeof values.Acc_Emp_ID !== "string") ||
      !Number.isSafeInteger(Number(values.Acc_Emp_ID)) || Number(values.Acc_Emp_ID) <= 0) {
    throw new Error("Select an employee (officer).");
  }
  for (const field of ["Security_Deposit", "Collateral", "Credit_Limit"]) {
    const value = values[field];
    if (value === undefined || value === null || value === "") continue;
    if ((typeof value !== "number" && typeof value !== "string") || !Number.isFinite(Number(value)) || Number(value) < 0) {
      throw new Error(`${field.replaceAll("_", " ")} must be a non-negative number.`);
    }
  }
  return values;
}

export async function saveCustomerAccount(input: unknown, existingId?: number, selectedAccountId?: number): Promise<Record<string, unknown>> {
  const values = customerValues(input);
  if (existingId !== undefined && (!Number.isSafeInteger(existingId) || existingId <= 0)) throw new Error("Invalid customer number.");
  if (selectedAccountId !== undefined && (!Number.isSafeInteger(selectedAccountId) || selectedAccountId <= 0)) throw new Error("Invalid selected account number.");
  if (existingId !== undefined && selectedAccountId !== undefined) throw new Error("An existing customer's account cannot be replaced.");
  const [accountMeta, customerMeta] = await Promise.all([getTableMeta("Acc_Head"), getTableMeta("Customer")]);
  for (const meta of [accountMeta, customerMeta]) {
    for (const col of meta.columns) {
      const value = col.name === "First_Lvl" ? values.Name : values[col.name];
      if (typeof value === "string" && col.maxLength !== null && col.maxLength > 0 && value.length > col.maxLength) {
        throw new Error(`${col.name === "First_Lvl" ? "Name" : col.name} must be at most ${col.maxLength} characters.`);
      }
    }
  }
  const idColumns = [accountMeta.columns.find((c) => c.name === "Acc_Head_ID"), customerMeta.columns.find((c) => c.name === "Acc_Cus_ID")];
  const maxId = Math.min(...idColumns.map((col) =>
    col?.precision ? 10 ** Math.min(col.precision, 15) - 1 : 2147483647
  ));
  const tx = new sql.Transaction(await getPool());
  let committed = false;
  try {
    await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    const run = async (text: string, params: Record<string, unknown> = {}) => {
      const request = new sql.Request(tx);
      for (const [key, value] of Object.entries(params)) request.input(key, value as never);
      return request.query(text);
    };
    const write = async (meta: TableMeta, data: Record<string, unknown>, id?: number) => {
      const columns: string[] = [];
      const params: Record<string, unknown> = {};
      for (const col of meta.columns) {
        if (col.identity || !(col.name in data)) continue;
        const value = coerceValue(col, data[col.name]);
        if (value === undefined) continue;
        columns.push(col.name);
        params[`v${columns.length}`] = value;
      }
      const table = `[dbo].${ident(meta.table)}`;
      if (id === undefined) {
        await run(`INSERT INTO ${table} (${columns.map(ident).join(", ")}) VALUES (${columns.map((_, i) => `@v${i + 1}`).join(", ")});`, params);
      } else {
        const key = meta.table === "Customer" ? "Acc_Cus_ID" : "Acc_Head_ID";
        await run(`UPDATE ${table} SET ${columns.map((col, i) => `${ident(col)} = @v${i + 1}`).join(", ")} WHERE ${ident(key)} = @id;`, { ...params, id });
      }
    };
    // Lock tables in the same order for creates and edits. Allocation also checks
    // orphan Customer IDs so neither an existing account nor profile is reused.
    const number = (await run(`SELECT MAX(Acc_Head_ID) AS lastId
      FROM [dbo].[Acc_Head] WITH (TABLOCKX, HOLDLOCK) WHERE Acc_Type_ID = @type;`,
      { type: ACCOUNTS_RECEIVABLE_TYPE_ID })).recordset[0];
    await run("SELECT COUNT_BIG(*) AS n FROM [dbo].[Customer] WITH (TABLOCKX, HOLDLOCK);");
    let id = existingId ?? selectedAccountId ?? Math.max(Number(number?.lastId ?? 0) + 1, ACCOUNTS_RECEIVABLE_TYPE_ID * 100000 + 1);
    if (existingId === undefined && selectedAccountId === undefined) {
      while (id <= maxId) {
        const used = (await run(`SELECT Acc_Head_ID AS id FROM [dbo].[Acc_Head] WHERE Acc_Head_ID = @id
          UNION ALL SELECT Acc_Cus_ID AS id FROM [dbo].[Customer] WHERE Acc_Cus_ID = @id;`, { id })).recordset;
        if (!used.length) break;
        id++;
      }
    }
    if (id > maxId) throw new Error("No customer account numbers are available.");
    if (!(await run("SELECT Acc_Emp_ID FROM [dbo].[Employee] WHERE Acc_Emp_ID = @id;", { id: Number(values.Acc_Emp_ID) })).recordset.length) {
      throw new Error("Selected employee no longer exists.");
    }
    if (existingId !== undefined && !(await run("SELECT Acc_Cus_ID FROM [dbo].[Customer] WHERE Acc_Cus_ID = @id;", { id })).recordset.length) {
      throw new Error("Customer no longer exists. Reload the customer list.");
    }
    if (selectedAccountId !== undefined && (await run("SELECT Acc_Cus_ID FROM [dbo].[Customer] WHERE Acc_Cus_ID = @id;", { id })).recordset.length) {
      throw new Error("This account already has customer details. Select that customer to edit it.");
    }
    const account = (await run("SELECT Acc_Type_ID, First_Lvl, Second_Lvl, Third_Lvl, Forth_Lvl, Fifth_Lvl FROM [dbo].[Acc_Head] WHERE Acc_Head_ID = @id;", { id })).recordset[0];
    if (selectedAccountId !== undefined && !account) throw new Error("Selected Accounts Receivable account no longer exists.");
    if (account) {
      if (Number(account.Acc_Type_ID) !== ACCOUNTS_RECEIVABLE_TYPE_ID) throw new Error("This customer number belongs to a different account type.");
      const nameColumn = ["Fifth_Lvl", "Forth_Lvl", "Third_Lvl", "Second_Lvl", "First_Lvl"].find((col) => String(account[col] ?? "").trim()) ?? "First_Lvl";
      // The existing account-update trigger rebuilds opening-balance ledger rows.
      // Leave the account untouched when only customer contact details change.
      if (String(account[nameColumn] ?? "") !== values.Name) {
        await write(accountMeta, { [nameColumn]: values.Name }, id);
      }
    } else {
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
      await write(accountMeta, {
        Acc_Head_ID: id, Acc_Type_ID: ACCOUNTS_RECEIVABLE_TYPE_ID, First_Lvl: values.Name,
        Second_Lvl: null, Third_Lvl: null, Forth_Lvl: null, Fifth_Lvl: null,
        OP_Bal: 0, OP_Date: today, Active: true,
      });
    }
    await write(customerMeta, existingId === undefined ? { ...values, Acc_Cus_ID: id } : values, existingId);
    const row = (await run("SELECT * FROM [dbo].[Customer] WHERE Acc_Cus_ID = @id;", { id })).recordset[0];
    if (!row) throw new Error("Customer could not be saved.");
    await tx.commit();
    committed = true;
    return row;
  } catch (error) {
    if (!committed) { try { await tx.rollback(); } catch { /* Already rolled back by SQL Server. */ } }
    throw error;
  }
}
