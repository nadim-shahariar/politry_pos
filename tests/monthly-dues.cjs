const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
function load(file,deps={}){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:name=>deps[name]??require(name),Date,URL,URLSearchParams});return exports;}
const lib=load('lib/monthlyDues.ts');
const rows=[{customerId:1,customerName:'Buyer',kg:100,sales:1000,credit:200},{customerId:2,customerName:'Paid buyer',kg:30,sales:300,credit:500},{customerId:3,customerName:'Settled',kg:20,sales:200,credit:200}];
const data=lib.buildMonthlyDues(rows);
assert.equal(data.totals.due,800);assert.equal(data.totals.kg,150);assert.equal(data.totals.sales,1500);assert.equal(data.totals.applied,700);assert.equal(data.customers.length,3);assert.equal(data.customers[1].balance,0);assert.equal(lib.buildMonthlyDues([]).totals.due,0);
assert.equal(lib.buildMonthlyDues([{...rows[0],opening:99999}]).totals.due,800,'Previous dues must never affect the monthly balance');
let authorized=true,calls=[];
const {GET}=load('app/api/reports/monthlyDues/route.ts',{'next/server':{NextResponse:{json:body=>({body,status:200})}},'@/lib/apiAuth':{requireApiSession:async()=>{if(!authorized)throw Object.assign(new Error('Login required'),{status:401});},apiErrorResponse:(error,status)=>({status:error.status??status})},'@/lib/ledgerCriteria':load('lib/ledgerCriteria.ts'),'@/lib/monthlyDues':lib,'@/lib/db':{query:async(sql,params)=>{calls.push({sql,params});return rows;}}});
(async()=>{
for(const [month,end] of [['2024-02','2024-03-01'],['2026-12','2027-01-01']]){const result=await GET(new Request(`http://localhost?month=${month}`));assert.equal(result.status,200);assert.equal(result.body.totals.due,800);assert.equal(calls.at(-1).params.toExclusive.toISOString().slice(0,10),end);assert.ok(calls.at(-1).sql.includes('A.Acc_Type_ID=15'));assert.ok(calls.at(-1).sql.includes('FROM InvoiceTotals S'));assert.ok(calls.at(-1).sql.includes('Voucher_Date>=@from'));assert.ok(calls.at(-1).sql.includes('GROUP BY H.Acc_Cus_ID'));assert.ok(!calls.at(-1).sql.includes('AS opening'));}
const before=calls.length;
for(const month of ['', '2026-13','2026-2','9999-12'])assert.equal((await GET(new Request(`http://localhost?month=${month}`))).status,400);
authorized=false;assert.equal((await GET(new Request('http://localhost?month=2026-11'))).status,401);assert.equal(calls.length,before);
console.log('Passed monthly sales, KG, collections, excluded previous dues, fully paid buyers, leap month, year rollover, validation and authentication.');
})().catch(error=>{console.error(error);process.exitCode=1;});
