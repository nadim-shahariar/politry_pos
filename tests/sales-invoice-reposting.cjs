// Reproduces the legacy insert trigger and missing detail-delete trigger.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
function load(file,deps={}){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,{exports,require:n=>deps[n]??require(n),Date});return exports;}
const {TRANSACTIONS}=load('lib/screens/transactions.ts');
const config=TRANSACTIONS.salesInvoice;
const invoice='SI26-11-0401',customer=1510069,item=5120025;
const input={mode:'edit',originalKey:invoice,values:{S_Inv_ID:invoice,S_Inv_date:'2026-11-08',Acc_Cus_ID:customer,Acc_Emp_ID:1},details:[{Acc_Cus_ID:customer,Godown_ID:1,Acc_Item_Sales_ID:item,Qty:34.3,Sales_Price:155,Product_Discount:0,Status:'Sales'}]};
function harness(fail=false){
 let header={...input.values,G_Total:5316.5},details=[{...input.details[0],Sr_No:100}],ledger=[{account:customer,dr:10633,cr:0},{account:item,dr:0,cr:5316.5},{account:item,dr:0,cr:5316.5}],stock=[34.3,34.3],snapshot,commits=0,rollbacks=0;
 const calls=[];
 class Transaction{async begin(){snapshot=structuredClone({header,details,ledger,stock});}async commit(){commits++;}async rollback(){({header,details,ledger,stock}=snapshot);rollbacks++;}}
 class Request{constructor(){this.params={};}input(k,v){this.params[k]=v;}async query(text){calls.push(text);const p=this.params;
  if(text.startsWith('SELECT [S_Inv_ID]'))return{recordset:header?[header]:[]};
  if(text.startsWith('SELECT Acc_Head_ID'))return{recordset:[{Acc_Head_ID:customer}]};
  if(text.includes('AS maxSerial'))return{recordset:[{maxSerial:100}]};
  if(text.includes('COUNT_BIG'))return{recordset:[{n:details.length}]};
  if(text.startsWith('SELECT *'))return{recordset:header?[header]:[]};
  if(text.startsWith('UPDATE')){for(const [,col,param]of text.matchAll(/\[([^\]]+)\] = @(v\d+)/g))header[col]=p[param];return{recordset:[]};}
  if(text.startsWith('DELETE')){
   assert.equal(p.documentKey,invoice);
   if(text.includes('[Store_Ledger]'))stock=[];
   else if(text.includes('[Ledger]'))ledger=[];
   else if(text.includes('[Sales_Invoice_detail]'))details=[];
   else if(text.includes('[Sales_Invoice]'))header=null;
   else throw Error(text);
   return{recordset:[]};
  }
  if(text.startsWith('INSERT')){
   if(fail)throw Error('Simulated insert failure');
   const columns=/\(([^)]+)\) VALUES/.exec(text)[1].split(',').map(c=>c.trim().slice(1,-1));
   const row=Object.fromEntries(columns.map((c,i)=>[c,p[`v${i+1}`]]));details.push(row);
   // The provided trigger appends one credit and sets customer DR to SUM(CR).
   ledger.push({account:row.Acc_Item_Sales_ID,dr:0,cr:row.Qty*row.Sales_Price});
   const total=ledger.reduce((sum,r)=>sum+r.cr,0),existing=ledger.find(r=>r.account===header.Acc_Cus_ID);
   if(existing)existing.dr=total;else ledger.push({account:header.Acc_Cus_ID,dr:total,cr:0});
   stock.push(row.Qty);return{recordset:[]};
  }
  throw Error(text);
 }}
 const col=(name)=>({name,dataType:name.endsWith('date')?'datetime':/Qty|Price|Discount|Total|Sr_No|Acc_.*ID|Godown/.test(name)?'money':'varchar',nullable:true,identity:false,maxLength:null});
 const headerCols=[...config.headerFields.map(f=>f.col),'Acc_Cus_ID'];
 const detailCols=['Sr_No','S_Inv_ID',...config.detailFields.filter(f=>f.col!=='Acc_Cus_ID').map(f=>f.col)];
 const service=load('lib/documentTransactions.ts',{
  mssql:{Transaction,Request,ISOLATION_LEVEL:{SERIALIZABLE:1}},'./db':{getPool:async()=>({})},
  './meta':{getTableMeta:async table=>({table,primaryKey:[table===config.headerTable?'S_Inv_ID':'Sr_No'],columns:(table===config.headerTable?headerCols:detailCols).map(col)})},
  './crud':{coerceValue:load('lib/crud.ts',{'./db':{},'./meta':{},'./sql':{}}).coerceValue},
  './sql':{ident:n=>`[${n}]`},'./entryValidation':load('lib/entryValidation.ts'),
  './discounts':load('lib/discounts.ts'),'./salesInvoiceBatch':load('lib/salesInvoiceBatch.ts'),'./screens/transactions':{TRANSACTIONS},'./voucherNumber':{},'./ledgerSequence':{ledgerHasSeqNo:async()=>false},
 });
 return{...service,state:()=>({header,details,ledger,stock,commits,rollbacks}),calls};
}
(async()=>{
 const h=harness();
 for(let i=0;i<2;i++){
  await h.saveDocument('salesInvoice',input);
  const s=h.state();assert.equal(s.header.G_Total,5316.5);assert.equal(s.details.length,1);
  assert.equal(s.ledger.length,2);assert.equal(s.ledger.find(r=>r.account===customer).dr,5316.5);
  assert.equal(s.ledger.reduce((sum,r)=>sum+r.dr-r.cr,0),0);assert.deepEqual(s.stock,[34.3]);
 }
 await h.deleteDocument('salesInvoice',invoice);
 assert.equal(h.state().header,null);assert.equal(h.state().ledger.length,0);assert.equal(h.state().stock.length,0);
 const failed=harness(true),before=structuredClone(failed.state());
 await assert.rejects(failed.saveDocument('salesInvoice',input),/Simulated insert failure/);
 const after=failed.state();for(const key of ['header','details','ledger','stock'])assert.deepEqual(after[key],before[key]);
 assert.equal(after.commits,0);assert.equal(after.rollbacks,1);
 console.log('Passed doubled invoice reproduction, repeat-save accounting/stock rebuild, delete cleanup and failed-rebuild rollback.');
})().catch(error=>{console.error(error);process.exitCode=1;});
