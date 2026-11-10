// Scoped repair for proven duplicate postings on a single, undiscounted invoice line.
// Dry run: node scripts/repair-invoice-postings.cjs SI26-11-0402
// Apply:   node scripts/repair-invoice-postings.cjs SI26-11-0402 --apply
const fs = require('node:fs');
const path = require('node:path');
const { isIP } = require('node:net');
const { loadEnvConfig } = require('@next/env');
const sql = require('mssql');
const same = (a, b) => Math.abs(Number(a) - Number(b)) < 0.005;
const ident = (name) => `[${name.replace(/]/g, ']]')}]`;

async function main() {
  const invoice = process.argv[2];
  if (!/^SI\d{2}-\d{2}-\d+$/.test(invoice || '') || process.argv.slice(3).some(arg => arg !== '--apply')) {
    throw new Error('Usage: node scripts/repair-invoice-postings.cjs SI26-11-0402 [--apply]');
  }
  const apply = process.argv.includes('--apply');
  loadEnvConfig(process.cwd());
  for (const key of ['DB_SERVER', 'DB_USER', 'DB_PASSWORD', 'DB_NAME']) {
    if (!process.env[key]) throw new Error(`${key} is not configured.`);
  }
  const trustServerCertificate = process.env.DB_TRUST_CERT !== 'false';
  const pool = await new sql.ConnectionPool({
    server: process.env.DB_SERVER, port: Number(process.env.DB_PORT || 1433),
    user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
    options: { encrypt: process.env.DB_ENCRYPT !== 'false', trustServerCertificate,
      serverName: process.env.DB_TLS_SERVER_NAME || (isIP(process.env.DB_SERVER) && trustServerCertificate ? 'localhost' : undefined) },
    connectionTimeout: 10000, requestTimeout: 30000,
  }).connect();
  const tx = new sql.Transaction(pool);
  let active = false;
  try {
    await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    active = true;
    const run = async (text, params = {}) => {
      const request = new sql.Request(tx).input('invoice', sql.VarChar(100), invoice);
      for (const [key, value] of Object.entries(params)) request.input(key, value);
      return request.query(text);
    };
    // Also serialize with the legacy triggers' MAX(Ledger_ID)+1 allocation.
    const result = await run(`
      SELECT * FROM dbo.Sales_Invoice WITH (TABLOCKX, HOLDLOCK) WHERE S_Inv_ID=@invoice;
      SELECT * FROM dbo.Sales_Invoice_detail WITH (TABLOCKX, HOLDLOCK) WHERE S_Inv_ID=@invoice;
      SELECT * FROM dbo.Ledger WITH (TABLOCKX, HOLDLOCK) WHERE Voucher_ID=@invoice;
      SELECT * FROM dbo.Store_Ledger WITH (TABLOCKX, HOLDLOCK) WHERE Voucher_ID=@invoice;
      SELECT name FROM sys.columns WHERE object_id=OBJECT_ID('dbo.Sales_Invoice_detail')
        AND is_identity=0 AND is_computed=0 AND system_type_id<>189 ORDER BY column_id;
    `);
    const [headers, details, ledger, stock, columns] = result.recordsets;
    if (headers.length !== 1 || details.length !== 1) throw new Error('Repair requires exactly one header and one source line.');
    const header = headers[0], line = details[0];
    const expected = Math.round(Number(line.Qty) * Number(line.Sales_Price) * 100) / 100;
    if (!(expected > 0) || Number(line.Product_Discount || 0) !== 0 || !same(header.G_Total, expected)) {
      throw new Error('Source total or discount requires manual review. No changes made.');
    }
    const debits = ledger.filter(row => Number(row.Acc_Head_ID) === Number(header.Acc_Cus_ID));
    const credits = ledger.filter(row => Number(row.Acc_Head_ID) === Number(line.Acc_Item_Sales_ID));
    if (debits.length === 1 && credits.length === 1 && ledger.length === 2 && same(debits[0].DR, expected) && same(debits[0].CR, 0)) {
      console.log(`${invoice}: already correct; no changes made.`);
      await tx.rollback(); active = false; return;
    }
    if (debits.length !== 1 || credits.length < 2 || ledger.length !== credits.length + 1 ||
        !credits.every(row => same(row.CR, expected) && same(row.DR, 0)) ||
        !same(debits[0].DR, expected * credits.length) || !same(debits[0].CR, 0)) {
      throw new Error('Postings are not a simple exact duplication. No changes made.');
    }
    console.log(JSON.stringify({ invoice, expected, currentDebit: debits[0].DR, duplicateCredits: credits.length, stockRows: stock.length, apply }));
    if (!apply) { await tx.rollback(); active = false; return; }
    const directory = path.resolve('_work', 'invoice-repair-backups');
    fs.mkdirSync(directory, { recursive: true });
    const backup = path.join(directory, `${invoice}-${Date.now()}.json`);
    fs.writeFileSync(backup, JSON.stringify({ database: process.env.DB_NAME, server: process.env.DB_SERVER, headers, details, ledger, stock }, null, 2), { flag: 'wx', mode: 0o600 });
    await run('DELETE FROM dbo.Sales_Invoice_detail WHERE S_Inv_ID=@invoice; DELETE FROM dbo.Ledger WHERE Voucher_ID=@invoice; DELETE FROM dbo.Store_Ledger WHERE Voucher_ID=@invoice;');
    const names = columns.map(col => col.name);
    const params = Object.fromEntries(names.map((name, index) => [`p${index}`, line[name]]));
    await run(`INSERT INTO dbo.Sales_Invoice_detail (${names.map(ident).join(',')}) VALUES (${names.map((_, index) => `@p${index}`).join(',')});`, params);
    const checks = (await run(`
      SELECT * FROM dbo.Ledger WHERE Voucher_ID=@invoice;
      SELECT * FROM dbo.Store_Ledger WHERE Voucher_ID=@invoice;
      SELECT * FROM dbo.Sales_Invoice_detail WHERE S_Inv_ID=@invoice;
    `)).recordsets;
    const debit = checks[0].find(row => Number(row.Acc_Head_ID) === Number(header.Acc_Cus_ID));
    const balance = checks[0].reduce((sum, row) => sum + Number(row.DR || 0) - Number(row.CR || 0), 0);
    if (checks[0].length !== 2 || !debit || !same(debit.DR, expected) || !same(balance, 0) ||
        checks[1].length !== 1 || !same(checks[1][0].Issue_Qty_Packs, line.Qty) || checks[2].length !== 1 ||
        !names.every(name => {
          const before = line[name], after = checks[2][0][name];
          return before instanceof Date ? +before === +after : before === after;
        })) throw new Error('Rebuilt postings failed verification; rolling back.');
    await tx.commit(); active = false;
    console.log(JSON.stringify({ invoice, repairedDebit: debit.DR, balanced: true, stockRows: 1, backup }));
  } finally {
    if (active) { try { await tx.rollback(); } catch {} }
    await pool.close();
  }
}
main().catch(error => { console.error('Invoice repair failed:', error.message); process.exitCode = 1; });
