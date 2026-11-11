const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const exportsObject = {};
let captured;
let responseRows=[];const calls=[];
const columns = [['S_Inv_ID','varchar'],['S_Inv_date','datetime'],['Acc_Cus_ID','int'],['G_Total','money'],['Descs','text'],['Photo','image']].map(([name,dataType])=>({name,dataType}));
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/crud.ts','utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText, {
  exports: exportsObject,
  require: name => ({
    './db': {query: async (sql,params) => {captured={sql,params};calls.push(captured);if(sql.includes('AS customerName')) { assert.ok(sql.includes('ORDER BY invoiceId, customerId')); assert.ok(sql.includes('FROM Sales_Invoice D')); assert.ok(!sql.includes('SELECT DISTINCT')); return [
      {invoiceId:'SI26-11-0394',customerId:15,customerName:'Buyer Ali'},
      {invoiceId:'SI26-11-0394',customerId:16,customerName:'Buyer Karim'},
      {invoiceId:'SI26-11-0394',customerId:15,customerName:'Buyer Ali'},
     ]; } return responseRows; }},
    './meta': {getTableMeta:async()=>({columns,primaryKey:['S_Inv_ID']})},
    './sql': {ident: name => {assert.match(name,/^[A-Za-z_][A-Za-z0-9_]*$/);return `[${name}]`;}, isValidIdentifier:name=>/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)},
  })[name],
});
(async()=>{
  await exportsObject.listRows('Sales_Invoice',{search:'Ali_50%',filter:{column:'Posted',value:1},top:300});
  assert.equal(captured.params.q,'%Ali~_50~%%');
  assert.equal(captured.params.fval,1);
  assert.ok(captured.sql.includes('CONVERT(nvarchar(max), [Sales_Invoice].[S_Inv_date], 23)'));
  assert.ok(captured.sql.includes('[Sales_Invoice].[Acc_Cus_ID] IN (SELECT [SearchAccount].[Acc_Head_ID]'));
  assert.ok(captured.sql.includes('[SearchAccount].[Fifth_Lvl] LIKE @q'));
  assert.ok(!captured.sql.includes('CONVERT(nvarchar(max), [Sales_Invoice].[Photo]'));
  assert.ok(!captured.sql.includes('Ali_50%'));
  assert.ok(captured.sql.includes('SELECT [SearchDetail].[S_Inv_ID] FROM [Sales_Invoice_detail]'));
  assert.ok(captured.sql.includes('[GoodsAccount].[First_Lvl] LIKE @q'));
  assert.ok(captured.sql.includes('[SearchDetail].[Sales_Price]) LIKE @q'));
  await exportsObject.listRows('Sales_Invoice',{search:'abc',searchOn:['Missing','Descs']});
  assert.ok(captured.sql.includes('[Sales_Invoice].[Descs], 23) LIKE'));
  assert.ok(!captured.sql.includes('[Missing]'));
  await exportsObject.listRows('Sales_Invoice',{search:'abc',searchOn:['Missing']});
  assert.ok(captured.sql.includes('WHERE 1 = 0'));
  await exportsObject.listRows('Credit_Voucher_Cash',{search:'Customer name'});
  assert.ok(captured.sql.includes('SELECT [SearchDetail].[CC_Voucher_ID] FROM [Credit_Voucher_Cash_Detail]'));
  assert.ok(captured.sql.includes('[SearchDetail].[Acc_Cr_ID] IN (SELECT [CreditAccount].[Acc_Head_ID]'));
  assert.ok(captured.sql.includes('[SearchDetail].[Amount]) LIKE @q'));
  assert.ok(captured.sql.includes('[SearchDetail].[Particulars] LIKE @q'));
  assert.ok(captured.sql.includes('[CreditAccount].[Fifth_Lvl] LIKE @q'));
  await exportsObject.listRows('Sales_Invoice',{dateFilter:{column:'S_Inv_date',date:'2026-11-09'}});
  assert.ok(captured.sql.includes('[S_Inv_date] >= @dateFrom AND [S_Inv_date] < @dateTo'));
  assert.equal(captured.params.dateFrom.toISOString(),'2026-11-09T00:00:00.000Z');
  assert.equal(captured.params.dateTo.toISOString(),'2026-11-10T00:00:00.000Z');
  await assert.rejects(exportsObject.listRows('Sales_Invoice',{dateFilter:{column:'S_Inv_date',date:'2026-02-30'}}),/valid search date/);
  await assert.rejects(exportsObject.listRows('Sales_Invoice',{dateFilter:{column:'G_Total',date:'2026-11-09'}}),/Invalid date column/);
  responseRows=[{CC_Voucher_ID:'CC26-11-0132'}];
  const beforeExact=calls.length;
  const exact=await exportsObject.listRows('Credit_Voucher_Cash',{search:'CC26-11-0132'});
  assert.equal(exact.length,1);assert.equal(calls.length,beforeExact+1);
  assert.ok(captured.sql.includes('[CC_Voucher_ID] = CONVERT(varchar(100), @exactNumber)'));
  assert.equal(captured.params.exactNumber,'CC26-11-0132');
  responseRows=[];
  const beforeMissing=calls.length;
  const missing=await exportsObject.listRows('Sales_Invoice',{search:'SI26-11-0394'});
  assert.equal(missing.length,0);assert.equal(calls.length,beforeMissing+1,'A missing complete invoice number must never run broad history search.');
  assert.equal(captured.params.exactNumber,'SI26-11-0394');
  responseRows=[{S_Inv_ID:'SI26-11-0394'}];
  const buyers=await exportsObject.listRows('Sales_Invoice',{search:'SI26-11-0394'});
  assert.equal(buyers[0].CustomerNames,'Buyer Ali, Buyer Karim');
  assert.deepEqual(Object.values(captured.params),['SI26-11-0394']);
  responseRows=[];
  await exportsObject.listRows('Sales_Invoice',{});
  assert.ok(!captured.sql.includes('@q'));
  console.log('Passed record search: default fields, dates, account names, literal wildcards, filters, metadata validation and empty search.');
})().catch(error=>{console.error(error);process.exitCode=1;});
