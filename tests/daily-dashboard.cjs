const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
function load(file,deps={}){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:name=>deps[name]??require(name),Date,URL,URLSearchParams});return exports;}
const {buildDailyDashboard}=load('lib/dailyDashboard.ts');
const row={date:'2026-11-09',id:'SI1',customerId:1,customerName:'Customer 1',kg:0,sales:0,cash:0,particular:''};
const facts=[{...row,kind:'sale',kg:10,sales:1500},{...row,id:'CC1',kind:'cash',cash:500},{...row,id:'SI2',kind:'sale',kg:5,sales:750},{...row,id:'CC2',kind:'cash',customerId:2,customerName:'Old debt payer',cash:300,date:'2026-11-08'}];
const data=buildDailyDashboard(facts);
assert.equal(data.totals.kg,15);assert.equal(data.totals.sales,2250);assert.equal(data.totals.cash,800);assert.equal(data.totals.customers,2);
assert.equal(data.customers.find(row=>row.customerId===1).cash,500);
assert.equal(data.customers.find(row=>row.customerId===2).sales,0);
assert.equal(data.days.length,2);assert.equal(data.receipts.length,2);assert.equal(data.sales.length,2);
assert.equal(buildDailyDashboard([]).totals.cash,0);
let authorized=true,calls=[];
const {GET}=load('app/api/reports/dailyDashboard/route.ts',{
  'next/server':{NextResponse:{json:(body,options)=>({body,status:options?.status??200})}},
  '@/lib/apiAuth':{requireApiSession:async()=>{if(!authorized)throw Object.assign(new Error('Login required'),{status:401});},apiErrorResponse:(error,status)=>({body:{ok:false,error:error.message},status:error.status??status})},
  '@/lib/ledgerCriteria':load('lib/ledgerCriteria.ts'),'@/lib/dailyDashboard':{buildDailyDashboard},
  '@/lib/db':{query:async(sql,params)=>{calls.push({sql,params});return facts;}},
});
(async()=>{
  const result=await GET(new Request('http://localhost/api/reports/dailyDashboard?from=2026-11-08&to=2026-11-09'));
  assert.equal(result.status,200);assert.equal(result.body.totals.cash,800);
  assert.equal(calls[0].params.toExclusive.toISOString(),'2026-11-10T00:00:00.000Z');
  assert.ok(calls[0].sql.includes('CashAccount.Acc_Type_ID=11'),'Only actual cash-account receipts, not sale return notes or bank, count as cash.');
  assert.ok(calls[0].sql.includes('ISNULL(D.Amount,0)'),'Receipt amounts come from the customer detail, not repeated header totals.');
  assert.ok(calls[0].sql.includes('GROUP BY D.S_Inv_ID'),'Pre-aggregate KG to avoid multiplying invoice totals.');
  const before=calls.length;
  for(const query of ['', 'from=2026-11-10&to=2026-11-09', 'from=2026-02-30&to=2026-03-01'])assert.equal((await GET(new Request(`http://localhost/api/reports/dailyDashboard?${query}`))).status,400);
  authorized=false;assert.equal((await GET(new Request('http://localhost/api/reports/dailyDashboard?from=2026-11-09&to=2026-11-09'))).status,401);assert.equal(calls.length,before);
  console.log('Passed dashboard sales/cash totals, cash-only receipts, old-debt payers, date/customer grouping, inclusive dates, empty data, validation and authentication.');
})().catch(error=>{console.error(error);process.exitCode=1;});
