const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
function load(file,deps={}){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:name=>deps[name]??require(name),Date,URL,URLSearchParams});return exports;}
const lib=load('lib/monthlyDues.ts');
const rows=[{customerId:1,customerName:'Old debt',opening:1000,debit:0,credit:200},{customerId:2,customerName:'Advance',opening:0,debit:100,credit:300},{customerId:3,customerName:'Settled',opening:100,debit:100,credit:200}];
const data=lib.buildMonthlyDues(rows);
assert.equal(data.totals.due,800);assert.equal(data.totals.advance,200);assert.equal(data.totals.customers,1);assert.equal(data.customers.length,2);assert.equal(lib.buildMonthlyDues([]).totals.due,0);
let authorized=true,calls=[];
const {GET}=load('app/api/reports/monthlyDues/route.ts',{'next/server':{NextResponse:{json:body=>({body,status:200})}},'@/lib/apiAuth':{requireApiSession:async()=>{if(!authorized)throw Object.assign(new Error('Login required'),{status:401});},apiErrorResponse:(error,status)=>({status:error.status??status})},'@/lib/ledgerCriteria':load('lib/ledgerCriteria.ts'),'@/lib/monthlyDues':lib,'@/lib/db':{query:async(sql,params)=>{calls.push({sql,params});return rows;}}});
(async()=>{
for(const [month,end] of [['2024-02','2024-03-01'],['2026-12','2027-01-01']]){const result=await GET(new Request(`http://localhost?month=${month}`));assert.equal(result.status,200);assert.equal(result.body.totals.due,800);assert.equal(calls.at(-1).params.toExclusive.toISOString().slice(0,10),end);assert.ok(calls.at(-1).sql.includes('A.Acc_Type_ID=15'));}
const before=calls.length;
for(const month of ['', '2026-13','2026-2','9999-12'])assert.equal((await GET(new Request(`http://localhost?month=${month}`))).status,400);
authorized=false;assert.equal((await GET(new Request('http://localhost?month=2026-11'))).status,401);assert.equal(calls.length,before);
console.log('Passed monthly closing balances, old debt, advance, settled accounts, leap month, year rollover, validation and authentication.');
})().catch(error=>{console.error(error);process.exitCode=1;});
