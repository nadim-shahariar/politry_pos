import { query } from "./db";
import { ident } from "./sql";
import { ACCOUNTS_RECEIVABLE_TYPE_ID } from "./accountTree";

export type LookupItem = { value: string | number; label: string };

type LookupDef = {
  table: string;
  value: string;
  label: string;
  /** Extra columns whose concatenation forms the label, in order. */
  labelParts?: string[];
  /** Prefix the label with the stored value, e.g. "1110001-Cash in Hand". */
  prefixValue?: boolean;
  orderBy?: string;
  where?: string;
  limit?: number;
};

const CONCAT_SEP = " · ";

const LOOKUPS: Record<string, LookupDef> = {
  zone: { table: "Zone_Setup", value: "Zone_ID", label: "Zone_Name", orderBy: "Zone_Name" },
  country: { table: "Country", value: "Country_ID", label: "Country_Name", orderBy: "Country_Name" },
  department: { table: "Department", value: "Dept_ID", label: "Dept_Name", orderBy: "Dept_Name" },
  designation: { table: "Designation", value: "Desg_ID", label: "Desg_Name", orderBy: "Desg_Name" },
  employee: { table: "Employee", value: "Acc_Emp_ID", label: "E_Name", orderBy: "E_Name" },
  supplier: { table: "Supplier", value: "Acc_Sup_ID", label: "Firm_Name", orderBy: "Firm_Name" },
  customer: { table: "Customer", value: "Acc_Cus_ID", label: "Name", orderBy: "Name" },
  accountsReceivable: {
    table: "Acc_Head",
    value: "Acc_Head_ID",
    label: "First_Lvl",
    labelParts: ["First_Lvl", "Second_Lvl", "Third_Lvl", "Forth_Lvl", "Fifth_Lvl"],
    prefixValue: true,
    orderBy: "Acc_Head_ID",
    where: `[Acc_Type_ID] = ${ACCOUNTS_RECEIVABLE_TYPE_ID}`,
  },
  salesInvoice: {
    table: "Sales_Invoice",
    value: "S_Inv_ID",
    label: "S_Inv_ID",
    orderBy: "S_Inv_date",
  },
  salesItem: {
    table: "Sales_Item",
    value: "Acc_Item_Sales_ID",
    label: "S_Item_Name",
    orderBy: "S_Item_Name",
  },
  purchaseItem: {
    table: "Purchase_Item",
    value: "Acc_Item_Pur_ID",
    label: "P_Item_Name",
    orderBy: "P_Item_Name",
  },
  godown: { table: "Godown", value: "Godown_ID", label: "Godown_Name", orderBy: "Godown_Name" },
  matType: { table: "Mat_Type", value: "Mat_Type_ID", label: "Type_Name", orderBy: "Type_Name" },
  mesType: { table: "Mes_Type", value: "Mes_Type_ID", label: "Mes_Name", orderBy: "Mes_Name" },
  adjustType: {
    table: "Adjust_Type",
    value: "Adjust_Type_ID",
    label: "Adjust_Type_Name",
    orderBy: "Adjust_Type_Name",
  },
  bank: {
    table: "Bank_Information",
    value: "Bank_Info_ID",
    label: "Bank_Name",
    orderBy: "Bank_Name",
  },
  transport: {
    table: "Transport",
    value: "Transport_Id",
    label: "Transport_Name",
    orderBy: "Transport_Name",
  },
  fiscal: {
    table: "Fiscal_Year",
    value: "FiscalYear_ID",
    label: "FiscalYear_Name",
    orderBy: "FiscalYear_ID",
  },
  clientBank: {
    table: "ClientBankName",
    value: "ClientBankNo",
    label: "ClientBankName",
    orderBy: "ClientBankName",
  },
  userType: {
    table: "Security_User_Type",
    value: "User_Type_ID",
    label: "User_Type_Name",
    orderBy: "User_Type_Name",
  },
  accHead: {
    table: "Acc_Head",
    value: "Acc_Head_ID",
    label: "First_Lvl",
    labelParts: ["First_Lvl", "Second_Lvl", "Third_Lvl", "Forth_Lvl", "Fifth_Lvl"],
    prefixValue: true,
    orderBy: "Acc_Head_ID",
  },
};

export function isKnownLookup(kind: string): boolean {
  return Object.prototype.hasOwnProperty.call(LOOKUPS, kind);
}

export async function resolveLookup(
  kind: string,
  search?: string,
  limit = 500
): Promise<LookupItem[]> {
  const def = LOOKUPS[kind];
  if (!def) throw new Error(`Unknown lookup: ${kind}`);

  const labelParts = def.labelParts ?? [def.label];
  const valueRef = ident(def.value);
  const nameExpr =
    labelParts.length === 1
      ? `NULLIF(${ident(labelParts[0])}, '')`
      : `NULLIF(CONCAT_WS('${CONCAT_SEP}', ${labelParts.map((c) => ident(c)).join(", ")}), '')`;
  const labelExpr = def.prefixValue
    ? `CONVERT(varchar(20), ${valueRef}) + '-' + ${nameExpr}`
    : nameExpr;

  const whereParts: string[] = [];
  if (def.where) whereParts.push(def.where);
  const params: Record<string, unknown> = {};
  if (search && search.trim()) {
    params.q = `%${search.trim()}%`;
    whereParts.push(
      `(${labelParts.map((c) => `${ident(c)} LIKE @q`).join(" OR ")})`
    );
  }
  const where = whereParts.length ? `WHERE ${whereParts.join(" AND ")}` : "";
  const max = Math.min(def.limit ?? 2000, limit);

  const sqlText = `SELECT TOP ${max} ${valueRef} AS value,
      ISNULL(${labelExpr}, CONVERT(varchar(30), ${valueRef})) AS label
    FROM ${ident(def.table)}
    ${where}
    ORDER BY ${ident(def.orderBy ?? def.label)}`;

  if (kind === "accountsReceivable") {
    // Read account names directly; construct the hierarchy without SQL string helpers.
    const rows = await query<{ value: string | number } & Record<string, unknown>>(
      `SELECT TOP ${max} ${valueRef} AS value, ${labelParts.map(ident).join(", ")}
       FROM ${ident(def.table)} ${where} ORDER BY ${ident(def.orderBy ?? def.label)}`,
      params
    );
    return rows.map((row) => {
      const name = labelParts.map((column) => String(row[column] ?? "").trim()).filter(Boolean).join(CONCAT_SEP);
      return { value: row.value, label: name ? `${name} (${row.value})` : String(row.value) };
    });
  }

  const rows = await query<{ value: string | number; label: string }>(sqlText, params);
  return rows.map((r) => ({ value: r.value, label: r.label }));
}
