const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(file,deps={}) {
  const exports={};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText,{exports,require:(name)=>deps[name]??require(name),Date,Number});
  return exports;
}
const discounts=load('lib/discounts.ts');
function harness({failPosting=false,failInsert=false}={}) {
  let headers=new Map(),details=new Map(),ledger=new Map(),snapshot,commits=0,rollbacks=0;
  const calls=[];
  class Transaction {
    async begin(){snapshot=structuredClone([headers,details,ledger]);}
    async commit(){commits++;}
    async rollback(){[headers,details,ledger]=snapshot;rollbacks++;}
  }
  class Request {
    constructor(){this.params={};} input(key,value){this.params[key]=value;}
    async query(text){
      const p=this.params;calls.push({text,params:p});
      if(text.startsWith('SELECT Acc_Head_ID FROM'))return {recordset:p.customer===999?[]:[{Acc_Head_ID:p.customer??p.account}]};
      if(text.startsWith('SELECT Acc_Emp_ID'))return {recordset:[{Acc_Emp_ID:p.employee}]};
      if(text.startsWith('SELECT CC_Voucher_ID AS id'))return {recordset:[...headers.keys()].map(id=>({id}))};
      if(text.startsWith('SELECT Voucher_ID AS id'))return {recordset:[...ledger.keys()].map(id=>({id}))};
      if(text.startsWith('SELECT CC_Voucher_ID FROM'))return {recordset:headers.has(p.id)&&headers.get(p.id).note==='Sale Return Note'?[{CC_Voucher_ID:p.id}]:[]};
      if(text.includes('AS serial'))return {recordset:[{serial:1}]};
      if(text.startsWith('INSERT Credit_Voucher_Cash(')){headers.set(p.id,{...p});return {recordset:[]};}
      if(text.startsWith('INSERT Credit_Voucher_Cash_Detail(')){
        if(failInsert)throw new Error('insert failed');
        details.set(p.id,{...p});
        ledger.set(p.id,[{Acc_Head_ID:p.customer,dr:0,cr:failPosting?0:p.amount},{Acc_Head_ID:7110081,dr:p.amount,cr:0}]);
        return {recordset:[]};
      }
      if(text.startsWith('SELECT Acc_Head_ID,SUM'))return {recordset:ledger.get(p.id)??[]};
      if(text.startsWith('UPDATE Ledger')){for(const row of ledger.get(p.id)??[])if(row.Acc_Head_ID===p.customer)Object.assign(row,p);return {recordset:[]};}
      if(text.startsWith('DELETE FROM Ledger')){ledger.delete(p.id);return {recordset:[]};}
      if(text.startsWith('DELETE FROM Credit_Voucher_Cash_Detail')){details.delete(p.id);return {recordset:[]};}
      if(text.startsWith('DELETE FROM Credit_Voucher_Cash')){headers.delete(p.id);return {recordset:[]};}
      throw new Error(`Unexpected query: ${text}`);
    }
  }
  const service=load('lib/salesReturnNotes.ts',{'mssql':{Transaction,Request,ISOLATION_LEVEL:{SERIALIZABLE:1}},'./db':{getPool:async()=>({}),query:async()=>[]},'./discounts':discounts});
  return {service,calls,state:()=>({headers,details,ledger,commits,rollbacks})};
}
const input={date:'2026-11-09',customerId:1510001,kg:10,rate:150.25,employeeId:1,comments:''};
(async()=>{
  const h=harness();
  const validate=h.service.validateReturnNote;
  assert.equal(validate(input).amount,1502.5);
  for(const change of [{customerId:0},{kg:0},{kg:-1},{kg:true},{rate:''},{rate:-1},{date:'2026-02-30'},{id:'CC001'}])assert.throws(()=>validate({...input,...change}));
  const first=await h.service.saveReturnNote(input);
  assert.equal(first.id,'RN000001');
  let state=h.state();
  assert.equal(state.headers.get(first.id).date,input.date);
  assert.equal(state.headers.get(first.id).account,7110081,'Return must debit the return account, never cash.');
  let credit=state.ledger.get(first.id).find(row=>row.Acc_Head_ID===1510001);
  assert.equal(credit.cr,1502.5);assert.equal(credit.dr,0);
  assert.equal(credit.particular,'Sale Return Note | KG=10; Rate=150.25');
  assert.equal(credit.kg,10);assert.equal(credit.rate,150.25);
  await h.service.saveReturnNote({...input,id:first.id,kg:2,date:'2026-11-08'});
  state=h.state();assert.equal(state.ledger.size,1);
  assert.equal(state.ledger.get(first.id).find(row=>row.Acc_Head_ID===1510001).cr,300.5,'Editing replaces the deduction instead of adding it twice.');
  await h.service.deleteReturnNote(first.id);
  state=h.state();assert.equal(state.ledger.size,0);assert.equal(state.headers.size,0);assert.equal(state.details.size,0);
  await assert.rejects(()=>h.service.deleteReturnNote('CC001'));
  await assert.rejects(()=>h.service.saveReturnNote({...input,customerId:999}),/customer/);
  for(const flags of [{failPosting:true},{failInsert:true}]){
    const broken=harness(flags);
    await assert.rejects(()=>broken.service.saveReturnNote(input));
    const after=broken.state();assert.equal(after.headers.size,0);assert.equal(after.ledger.size,0);assert.equal(after.rollbacks,1);
  }
  assert.ok(h.calls.every(call=>!/(ALTER|CREATE|DISABLE)\s+(TABLE|TRIGGER)|Store_Ledger/i.test(call.text)), 'No schema, trigger or stock modifications.');
  console.log('Passed schema-free return notes: date, credit direction, KG × rate, narration, atomic edit/delete, validation and failed-post rollback.');
})().catch(error=>{console.error(error);process.exitCode=1;});
