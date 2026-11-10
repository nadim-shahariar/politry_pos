// Read-only comparison of invoice source data and its ledger postings.
const { loadEnvConfig } = require('@next/env');
const sql = require('mssql');
const { isIP } = require('node:net');
const { auditInvoiceLedger } = require('./lib/invoice-ledger-audit.cjs');

async function main() {
  const invoice = process.argv[2];
  if (!invoice || invoice.length > 100) throw new Error('Usage: node scripts/check-invoice-ledger.cjs SI26-11-0401');
  loadEnvConfig(process.cwd());
  for (const name of ['DB_SERVER', 'DB_USER', 'DB_PASSWORD', 'DB_NAME']) {
    if (!process.env[name]) throw new Error(`${name} is not configured.`);
  }
  const trustServerCertificate = process.env.DB_TRUST_CERT !== 'false';
  const serverName = process.env.DB_TLS_SERVER_NAME ||
    (isIP(process.env.DB_SERVER) && trustServerCertificate ? 'localhost' : undefined);
  const pool = new sql.ConnectionPool({
    server: process.env.DB_SERVER, port: Number(process.env.DB_PORT || 1433),
    user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
    options: { encrypt: process.env.DB_ENCRYPT !== 'false', trustServerCertificate, serverName },
    connectionTimeout: 10000, requestTimeout: 30000,
  });
  try {
    await pool.connect();
    const request = pool.request().input('invoice', sql.NVarChar(100), invoice);
    const result = await request.query(`
      SELECT S_Inv_ID, S_Inv_No_Manual, S_Inv_date, Acc_Cus_ID, G_Total
      FROM Sales_Invoice WHERE S_Inv_ID = @invoice OR S_Inv_No_Manual = @invoice;
      SELECT D.S_Inv_ID, D.Qty, D.Sales_Price, D.Product_Discount,
        D.Qty * D.Sales_Price AS Gross,
        D.Qty * D.Sales_Price - ISNULL(D.Product_Discount, 0) AS Net
      FROM Sales_Invoice_detail D JOIN Sales_Invoice H ON H.S_Inv_ID = D.S_Inv_ID
      WHERE H.S_Inv_ID = @invoice OR H.S_Inv_No_Manual = @invoice;
      SELECT L.Ledger_ID, L.Voucher_ID, L.Acc_Head_ID, L.DR, L.CR, L.Qty, L.Item_Rate
      FROM Ledger L JOIN Sales_Invoice H ON H.S_Inv_ID = L.Voucher_ID
      WHERE H.S_Inv_ID = @invoice OR H.S_Inv_No_Manual = @invoice
      ORDER BY L.Ledger_ID;
      SELECT OBJECT_NAME(parent_id) AS SourceTable, name AS TriggerName,
        is_disabled AS Disabled, OBJECT_DEFINITION(object_id) AS Definition
      FROM sys.triggers WHERE parent_id IN (OBJECT_ID('Sales_Invoice'), OBJECT_ID('Sales_Invoice_detail'));
    `);
    console.log(JSON.stringify({ audit: auditInvoiceLedger(result.recordsets[0], result.recordsets[1], result.recordsets[2]), invoiceHeaders: result.recordsets[0], invoiceLines: result.recordsets[1], ledgerPostings: result.recordsets[2], salesTriggers: result.recordsets[3] }, null, 2));
    if (!result.recordsets[0].length) throw new Error('Invoice not found. Check the invoice or manual number.');
  } finally {
    await pool.close();
  }
}
main().catch(error => {
  console.error('Invoice check failed:', error.code || error.message);
  process.exitCode = 1;
});
