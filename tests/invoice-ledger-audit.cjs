const assert=require('node:assert/strict');
const {auditInvoiceLedger}=require('../scripts/lib/invoice-ledger-audit.cjs');
const header={S_Inv_ID:'SI26-11-0401',Acc_Cus_ID:1510069,G_Total:5316.5};
const line={S_Inv_ID:header.S_Inv_ID,Gross:5316.5,Net:5316.5};
const credit={Voucher_ID:header.S_Inv_ID,Acc_Head_ID:5120025,DR:0,CR:5316.5};
const debit={Voucher_ID:header.S_Inv_ID,Acc_Head_ID:1510069,DR:10633,CR:0};
const [bad]=auditInvoiceLedger([header],[line],[credit,credit,debit]);
assert.equal(bad.excessCustomerDebit,5316.5);assert.equal(bad.sourceLineCount,1);assert.equal(bad.salePostingCount,2);
assert.ok(bad.warnings.some(message=>message.includes('Extra sale postings')));
assert.equal(auditInvoiceLedger([header],[line],[credit,{...debit,DR:5316.5}])[0].warnings.length,0);
// Identical lines can be valid: compare against the source count and totals.
assert.equal(auditInvoiceLedger([{...header,G_Total:10633}],[line,line],[credit,credit,debit])[0].warnings.length,0);
console.log('Passed excess-posting detection, corrected posting and valid repeated source lines.');
