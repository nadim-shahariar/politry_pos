import { validateSetupEntry } from "./entryValidation";
import { REGISTRY } from "./screens/registry";
import { TRANSACTIONS } from "./screens/transactions";
import { ApiAuthError } from "./apiAuth";
import type { AuthSession } from "./auth";

const setupTables = new Set(Object.values(REGISTRY)
  .filter((screen) => screen.kind === "setup")
  .map((screen) => screen.table.toLowerCase()));
const documentTables = new Set(Object.values(TRANSACTIONS)
  .flatMap((config) => [config.headerTable.toLowerCase(), config.detailTable.toLowerCase()]));
const readTables = new Set([
  ...setupTables, ...documentTables,
  "acc_head", "acc_type", "sales_target", "store_transfer", "vcurrentstockfinished", "tmptable_sales",
  "security_user_type", "security_access_define", "security_menu",
]);
const extraWriteTables = new Set(["acc_head", "sales_target", "store_transfer"]);

export function assertTableAccess(table: string, session: AuthSession, write = false): void {
  const name = table.toLowerCase();
  if (!readTables.has(name) || name === "login") throw new ApiAuthError("This table is not available through the data API.", 403);
  if ((name.startsWith("security_") || name === "acc_head" && write) && session.userType !== "Administrator") {
    throw new ApiAuthError("Administrator access is required.", 403);
  }
  if (!write) return;
  if (documentTables.has(name) || name === "customer") {
    throw new ApiAuthError("Use the dedicated document or customer endpoint to save this record.", 403);
  }
  if (!(setupTables.has(name) || extraWriteTables.has(name)) || name.startsWith("v")) {
    throw new ApiAuthError("This table is read-only.", 403);
  }
}

export function validateSetupTableEntry(table: string, values: unknown, partial = false): void {
  if (!values || typeof values !== "object" || Array.isArray(values)) throw new Error("Invalid entry data.");
  const config = Object.values(REGISTRY).find((screen) => screen.kind === "setup" && screen.table.toLowerCase() === table.toLowerCase());
  if (config?.kind === "setup") validateSetupEntry(config, values as Record<string, unknown>, partial);
}
