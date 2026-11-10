// Dry-run by default. Example: node scripts/repair-document-postings.cjs CC26-11-0129 --apply
const fs = require('node:fs');
const path = require('node:path');
const { isIP } = require('node:net');
const sql = require('mssql');
const { loadEnvConfig } = require('@next/env');
const { planPostingRepair } = require('./lib/posting-repair-plan.cjs');
const ident = value => `[${value.replace(/]/g, ']]')}]`;

async function repair(pool, id, apply) {
  const kind = id.startsWith('CC') ? 'cash' : 'invoice';
  const table = kind === 'cash' ? 'Credit_Voucher_Cash' : 'Sales_Invoice';
  const detailTable = kind === 'cash' ? 'Credit_Voucher_Cash_Detail' : 'Sales_Invoice_detail';
  const key = kind === 'cash' ? 'CC_Voucher_ID' : 'S_Inv_ID';
  const tx = new sql.Transaction(pool);
  let active = false;
  try {
    await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE); active = true;
    const run = async (text, params = {}) => {
      const request = new sql.Request(tx).input('id', sql.VarChar(100), id);
      for (const [name, value] of Object.entries(params)) request.input(name, value);
      return request.query(text);
    };
    const read = async () => (await run(`
      SELECT * FROM dbo.${ident(table)} WITH(TABLOCKX,HOLDLOCK) WHERE ${ident(key)}=@id;
      SELECT * FROM dbo.${ident(detailTable)} WITH(TABLOCKX,HOLDLOCK) WHERE ${ident(key)}=@id;
      SELECT * FROM dbo.Ledger WITH(TABLOCKX,HOLDLOCK) WHERE Voucher_ID=@id;
      SELECT * FROM dbo.Store_Ledger WITH(TABLOCKX,HOLDLOCK) WHERE Voucher_ID=@id;
    `)).recordsets;
    const [headers, details, ledger, stock] = await read();
    const creditAccounts = kind === 'cash' ? (await run(`SELECT Acc_Head_ID FROM dbo.Acc_Head WHERE Acc_Type_ID=15
      AND Acc_Head_ID IN (SELECT Acc_Head_ID FROM dbo.Ledger WHERE Voucher_ID=@id) OPTION(MAX_GRANT_PERCENT=1,MAXDOP 1);`)).recordset.map(row => Number(row.Acc_Head_ID)) : [];
    const plan = planPostingRepair({ kind, headers, details, ledger, stock, creditAccounts });
    console.log(JSON.stringify({ id, ...plan, ledgerRows: ledger.length, stockRows: stock.length, apply }));
    if (!apply || plan.action === 'none') { await tx.rollback(); active = false; return; }
    const directory = path.resolve('_work', 'invoice-repair-backups');
    fs.mkdirSync(directory, { recursive: true });
    const backup = path.join(directory, `${id}-${Date.now()}.json`);
    fs.writeFileSync(backup, JSON.stringify({ server: process.env.DB_SERVER, database: process.env.DB_NAME,
      id, plan, headers, details, ledger, stock }, null, 2), { flag: 'wx', mode: 0o600 });
    let columns;
    if (plan.action === 'rebuild-cash-postings') {
      columns = (await run(`SELECT name FROM sys.columns WHERE object_id=OBJECT_ID('dbo.${detailTable}')
        AND is_identity=0 AND is_computed=0 AND system_type_id<>189 ORDER BY column_id OPTION(MAX_GRANT_PERCENT=1,MAXDOP 1);`)).recordset.map(row => row.name);
      await run(`DELETE FROM dbo.${ident(detailTable)} WHERE ${ident(key)}=@id;`);
    }
    await run('DELETE FROM dbo.Ledger WHERE Voucher_ID=@id; DELETE FROM dbo.Store_Ledger WHERE Voucher_ID=@id;');
    if (columns) {
      for (const line of details) {
        await run(`INSERT INTO dbo.${ident(detailTable)} (${columns.map(ident).join(',')}) VALUES (${columns.map((_, i) => `@p${i}`).join(',')});`,
          Object.fromEntries(columns.map((name, i) => [`p${i}`, line[name]])));
      }
    }
    const [afterHeaders, afterDetails, afterLedger, afterStock] = await read();
    const after = planPostingRepair({ kind, headers: afterHeaders, details: afterDetails, ledger: afterLedger, stock: afterStock });
    if (after.action !== 'none') throw new Error('Verification failed; rolling back.');
    if (JSON.stringify(headers) !== JSON.stringify(afterHeaders)) throw new Error('Header changed; rolling back.');
    if (columns) {
      const canonical = rows => rows.map(row => JSON.stringify(columns.map(name => row[name]))).sort();
      if (JSON.stringify(canonical(details)) !== JSON.stringify(canonical(afterDetails))) throw new Error('Source lines changed; rolling back.');
    }
    await tx.commit(); active = false;
    console.log(JSON.stringify({ id, verified: true, backup }));
  } finally { if (active) { try { await tx.rollback(); } catch {} } }
}

async function main() {
  const args = process.argv.slice(2), ids = args.filter(arg => arg !== '--apply');
  if (!ids.length || ids.some(id => !/^(SI|CC)\d{2}-\d{2}-\d+$/.test(id))) throw new Error('Supply invoice/cash voucher IDs and optional --apply.');
  loadEnvConfig(process.cwd());
  for (const name of ['DB_SERVER', 'DB_USER', 'DB_PASSWORD', 'DB_NAME']) if (!process.env[name]) throw new Error(`${name} is required.`);
  const trustServerCertificate = process.env.DB_TRUST_CERT !== 'false';
  const pool = await new sql.ConnectionPool({ server: process.env.DB_SERVER, port: Number(process.env.DB_PORT || 1433),
    database: process.env.DB_NAME, user: process.env.DB_USER, password: process.env.DB_PASSWORD,
    options: { encrypt: process.env.DB_ENCRYPT !== 'false', trustServerCertificate,
      serverName: process.env.DB_TLS_SERVER_NAME || (isIP(process.env.DB_SERVER) && trustServerCertificate ? 'localhost' : undefined) },
    connectionTimeout: 10000, requestTimeout: 30000 }).connect();
  try { for (const id of ids) await repair(pool, id, args.includes('--apply')); } finally { await pool.close(); }
}
main().catch(error => { console.error('Posting repair failed:', error.message); process.exitCode = 1; });
