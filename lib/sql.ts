/**
 * Safe SQL identifier helpers and small query builders.
 * All user-supplied identifiers are validated against a strict pattern before
 * being bracketed, so they can never carry injection payloads.
 */

const IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function isValidIdentifier(value: string): boolean {
  return IDENT_RE.test(value);
}

/** Brackets a single identifier (e.g. table or column name) after validation. */
export function ident(name: string): string {
  if (!isValidIdentifier(name)) {
    throw new Error(`Invalid SQL identifier: ${name}`);
  }
  return `[${name}]`;
}

/** Brackets a possibly schema-qualified name. Only dbo and the name are allowed. */
export function tableRef(schemaOrName: string, maybeName?: string): string {
  if (maybeName) {
    if (schemaOrName.toLowerCase() !== "dbo") {
      throw new Error(`Unsupported schema: ${schemaOrName}`);
    }
    return `[dbo].${ident(maybeName)}`;
  }
  return ident(schemaOrName);
}

export function paramName(index: number): string {
  return `p${index}`;
}
